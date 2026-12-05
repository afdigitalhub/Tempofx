'use strict';
/*
 * Stage 3 chart: MT5 candles on M1–D1, live Bid/Ask, tick volume, and each member's own drawings.
 *
 * Data sources, in order of preference:
 *  1. TEMPOFX Chart Feed (read-only MT5 add-on, tfxc_ key): MT5's own bars on every timeframe with tick volume,
 *     Bid/Ask about once a second, and MT5's own MA/RSI/ATR values so the chart's maths can be checked.
 *  2. Without the Chart Feed: the member's stored MT5 M5 history (from the Trader) grouped into M15–D1 on the
 *     broker's own clock — exact for open/high/low/close. M1 and tick volume are not available this way.
 * Nothing here can place, change or close a trade.
 */
const crypto = require('crypto');
const Market = require('./market');

const TFS = [1, 5, 15, 30, 60, 240, 1440];
const FEED_KEY = /^Bearer\s+(tfxc_[A-Za-z0-9_-]{20,80})\s*$/;
const COLORS = /^#[0-9a-fA-F]{6}$/;
const KINDS = ['hline', 'trend', 'rect', 'zone', 'fib', 'text'];
const MAX_DRAWINGS = 300;
const M1_KEEP_DAYS = 14;
const PERSIST_MS = 15000;      // write the live state to the database at most this often
const LONGPOLL_MS = 20000;

module.exports = function register(ctx) {
  const { route, db, json, readJson, HttpError, bad, limit, sha256, requireUser, logActivity, clientIp } = ctx;

  /* ---------- live state per account, kept in memory (one server instance) and saved regularly ---------- */
  const live = new Map();
  async function liveOf(accountId) {
    let st = live.get(accountId);
    if (st) return st;
    const r = (await db.q('SELECT * FROM chart_feed WHERE account_id = $1', [accountId])).rows[0];
    st = { ver: 1, waiters: new Set(), persistedAt: Date.now(), dirty: false, row: !!r, forming: {}, lastClosed: {}, ind: {} };
    if (r) Object.assign(st, {
      symbol: r.symbol, digits: r.digits, point: Number(r.point), off: r.gmt_offset, bid: r.bid == null ? null : Number(r.bid), ask: r.ask == null ? null : Number(r.ask),
      tickAt: r.tick_at ? new Date(r.tick_at).getTime() : null, movedAt: r.moved_at ? new Date(r.moved_at).getTime() : null, receivedAt: r.received_at ? new Date(r.received_at).getTime() : null,
      forming: r.forming || {}, ind: r.ind || {}, version: r.feed_version, historyDone: r.history_done || {},
    });
    live.set(accountId, st);
    return st;
  }
  function bump(st) {
    st.ver++;
    for (const w of st.waiters) w();
    st.waiters.clear();
  }
  async function persist(accountId, st, force) {
    if (!force && Date.now() - st.persistedAt < PERSIST_MS) { st.dirty = true; return; }
    st.persistedAt = Date.now(); st.dirty = false;
    const d = (ms) => (ms ? new Date(ms) : null);
    await db.q(`INSERT INTO chart_feed (account_id, symbol, digits, point, gmt_offset, bid, ask, tick_at, moved_at, received_at, forming, ind, feed_version, history_done)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT (account_id) DO UPDATE SET symbol = EXCLUDED.symbol, digits = EXCLUDED.digits, point = EXCLUDED.point, gmt_offset = EXCLUDED.gmt_offset,
        bid = EXCLUDED.bid, ask = EXCLUDED.ask, tick_at = EXCLUDED.tick_at, moved_at = EXCLUDED.moved_at, received_at = EXCLUDED.received_at,
        forming = EXCLUDED.forming, ind = EXCLUDED.ind, feed_version = EXCLUDED.feed_version, history_done = EXCLUDED.history_done`,
      [accountId, st.symbol, st.digits, st.point, st.off, st.bid, st.ask, d(st.tickAt), d(st.movedAt), d(st.receivedAt), JSON.stringify(st.forming), JSON.stringify(st.ind), st.version || null, JSON.stringify(st.historyDone || {})]);
    st.row = true;
  }
  // Save anything still unsaved every 30 s.
  setInterval(() => { for (const [id, st] of live) if (st.dirty) persist(id, st, true).catch(() => {}); }, 30000).unref();

  /* ---------- Chart Feed key and authentication ---------- */
  async function feedAuth(req, body) {
    const mk = String(req.headers.authorization || '').match(FEED_KEY);
    if (!mk) throw new HttpError(401, 'Chart Feed key missing. Create one on the Chart page in TEMPOFX and paste it into the Chart Feed inputs.');
    const hash = sha256(mk[1]);
    limit('chartfeed:' + hash, 200, 60 * 1000);
    const { rows } = await db.q(`SELECT a.*, t.id AS token_id, u.status AS user_status FROM bridge_tokens t
      JOIN trading_accounts a ON a.id = t.account_id JOIN users u ON u.id = a.user_id
      WHERE t.token_hash = $1 AND t.scope = 'chart' AND t.revoked_at IS NULL`, [hash]);
    const acc = rows[0];
    if (!acc || acc.user_status !== 'active') throw new HttpError(401, 'Chart Feed key not recognised. Create a new one on the Chart page in TEMPOFX.');
    if (String(body.login || '') !== acc.login) throw new HttpError(403, `MT5 is logged into #${String(body.login || '?').slice(0, 20)}, but this Chart Feed key belongs to #${acc.login}.`);
    if (String(body.server || '').toLowerCase() !== acc.server.toLowerCase()) throw new HttpError(403, `MT5 server does not match the server saved in TEMPOFX (${acc.server}).`);
    if (Math.random() < 0.05) db.q('UPDATE bridge_tokens SET last_used_at = now() WHERE id = $1', [acc.token_id]).catch(() => {});
    return acc;
  }
  // Same account choice as the engine: the app's account switcher (X-Tfx-Account, ownership checked), else the first demo account.
  async function primaryAccount(u, req) {
    const id = req ? String(req.headers['x-tfx-account'] || '') : '';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
      const o = await db.q('SELECT * FROM trading_accounts WHERE id = $1 AND user_id = $2', [id, u.id]);
      if (o.rowCount) return o.rows[0];
      throw new HttpError(404, 'Account not found.');
    }
    const r = await db.q(`SELECT * FROM trading_accounts WHERE user_id = $1 ORDER BY (account_type = 'Demo') DESC, created_at ASC LIMIT 1`, [u.id]);
    if (!r.rowCount) throw new HttpError(404, 'Save your MT5 account first (Connected accounts).');
    return r.rows[0];
  }

  const W = require('./watch')({ ...ctx, primaryAccount });

  route('POST', /^\/api\/chart\/key$/, async (req, res) => {
    const u = await requireUser(req);
    limit('ckey:' + u.id, 10, 60 * 60 * 1000);
    const acc = await primaryAccount(u, req);
    const key = 'tfxc_' + crypto.randomBytes(24).toString('base64url');
    await db.tx(async (c) => {
      await c.query(`UPDATE bridge_tokens SET revoked_at = now() WHERE account_id = $1 AND scope = 'chart' AND revoked_at IS NULL`, [acc.id]);
      await c.query(`INSERT INTO bridge_tokens (account_id, token_hash, hint, scope) VALUES ($1, $2, $3, 'chart')`, [acc.id, sha256(key), key.slice(-4)]);
    });
    logActivity(u.id, 'Created a Chart Feed key (read-only market data)', clientIp(req));
    json(res, 201, { key, hint: key.slice(-4) });
  });

  /* ---------- the Chart Feed sends MT5 data ---------- */
  const num = (v, min, max) => { const x = Number(v); return isFinite(x) && x >= min && x <= max ? x : null; };
  function parseBar(a, off) {
    if (!Array.isArray(a) || a.length < 5) return null;
    const t = num(a[0], 1e9, 4e9), o = num(a[1], 0, 1e7), h = num(a[2], 0, 1e7), l = num(a[3], 0, 1e7), c = num(a[4], 0, 1e7);
    if (t == null || o == null || h == null || l == null || c == null || !(o > 0) || h < Math.max(o, c) - 1e-9 || l > Math.min(o, c) + 1e-9) return null;
    return [t - off, o, h, l, c, Math.round(num(a[5] || 0, 0, 1e12) || 0), Math.round(num(a[6] || 0, 0, 1e7) || 0)];
  }
  // One row per candle time: a batch that repeats a candle would make the database refuse the whole batch.
  const lastPerTime = (bars) => [...new Map(bars.map((b) => [b[0], b])).values()];
  const saveBars = (accountId, symbol, tf, bars0) => { const bars = lastPerTime(bars0); return bars.length ? db.q(
    `INSERT INTO chart_bars (account_id, symbol, tf, t, o, h, l, c, tv, sp)
     SELECT $1::uuid, $2, $3, * FROM unnest($4::bigint[], $5::numeric[], $6::numeric[], $7::numeric[], $8::numeric[], $9::bigint[], $10::int[])
     ON CONFLICT (account_id, symbol, tf, t) DO UPDATE SET o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l, c = EXCLUDED.c, tv = EXCLUDED.tv, sp = EXCLUDED.sp`,
    [accountId, symbol, tf, ...[0, 1, 2, 3, 4, 5, 6].map((k) => bars.map((b) => b[k]))]) : null; };

  route('POST', /^\/api\/chart\/feed$/, async (req, res) => {
    const b = await readJson(req, 2 * 1024 * 1024);
    const acc = await feedAuth(req, b);
    const st = await liveOf(acc.id);
    const symbol = String(b.symbol || '').slice(0, 40);
    if (!/^[A-Za-z0-9._#-]{3,40}$/.test(symbol)) throw bad('Invalid symbol from MT5.');
    // Broker clock offset: from MT5's server time against TEMPOFX's own UTC clock (independent of the member's computer clock),
    // rounded to whole quarter hours; older feeds send only gmt_offset.
    const srvT = num(b.server_time, 1e9, 4e9);
    const off = Math.round((srvT != null ? srvT - Date.now() / 1000 : (num(b.gmt_offset, -50400, 50400) || 0)) / 900) * 900;
    if (st.symbol && st.symbol !== symbol) { st.forming = {}; st.lastClosed = {}; st.ind = {}; st.historyDone = {}; }
    Object.assign(st, { symbol, off, digits: Math.round(num(b.digits, 0, 10) ?? 5), point: num(b.point, 1e-10, 1) || 0.00001, version: String(b.version || '').slice(0, 10), receivedAt: Date.now(), brokerConnected: b.mt5_connected === false ? false : b.mt5_connected === true ? true : null });
    let changed = false, saved = 0, dropped = 0;
    const bid = num(b.bid, 0, 1e7), ask = num(b.ask, 0, 1e7);
    if (bid > 0 && ask >= bid) {
      if (bid !== st.bid || ask !== st.ask) { st.movedAt = Date.now(); changed = true; }
      st.bid = bid; st.ask = ask;
      const tt = num(b.tick_time, 1e9, 4e9);
      if (tt != null) st.tickAt = Math.round((tt - off) * 1000);
    }
    // closed bars (history chunks, or the bar that just closed)
    const bars = b.bars && typeof b.bars === 'object' ? b.bars : {};
    for (const tf of TFS) {
      const arr = bars[String(tf)];
      if (!Array.isArray(arr) || !arr.length) continue;
      if (arr.length > 1000) throw bad('Too many candles in one request (max 1000 per timeframe).');
      const ok = [];
      for (const a of arr) { const x = parseBar(a, off); if (x) ok.push(x); else dropped++; }
      if (ok.length) { await saveBars(acc.id, symbol, tf, ok); saved += ok.length; const last = ok.reduce((m, x) => (x[0] > m[0] ? x : m)); if (!st.lastClosed[tf] || last[0] >= st.lastClosed[tf][0]) st.lastClosed[tf] = last; changed = true; }
    }
    // forming bar per timeframe (memory, saved with the live state)
    const fm = b.forming && typeof b.forming === 'object' ? b.forming : {};
    for (const tf of TFS) { const x = parseBar(fm[String(tf)], off); if (x) { st.forming[tf] = x.slice(0, 6); changed = true; } }
    // MT5's own indicator values on the last closed bar (used to check the chart's own maths)
    const ind = b.ind && typeof b.ind === 'object' ? b.ind : {};
    for (const tf of TFS) {
      const v = ind[String(tf)];
      if (!v || typeof v !== 'object') continue;
      const t = num(v.t, 1e9, 4e9);
      if (t == null) continue;
      st.ind[tf] = { t: t - off, ma: num(v.ma, 0, 1e7), rsi: num(v.rsi, 0, 100), atr: num(v.atr, 0, 1e6) };
    }
    if (b.history_done != null) { const tf = Math.round(num(b.history_done, 1, 1440) || 0); if (TFS.includes(tf)) { st.historyDone = { ...(st.historyDone || {}), [tf]: new Date().toISOString() }; } }
    // Another instrument a member opened on the Chart page (Chart Feed 1.2+): its candles, forming bars and Bid/Ask
    const x = b.x && typeof b.x === 'object' ? b.x : null;
    if (x && W.SYM.test(String(x.symbol || '')) && String(x.symbol) !== symbol) {
      const xs = String(x.symbol);
      if (!st.x || st.x.symbol !== xs) st.x = { symbol: xs, forming: {}, lastClosed: {}, historyDone: {} };
      const X = st.x; X.receivedAt = Date.now(); X.digits = Math.round(num(x.digits, 0, 10) ?? 5); X.point = num(x.point, 1e-10, 1e4) || 10 ** -X.digits;
      const xb = num(x.bid, 0, 1e9), xa = num(x.ask, 0, 1e9);
      if (xb > 0 && xa >= xb) { if (xb !== X.bid || xa !== X.ask) { X.movedAt = Date.now(); changed = true; } X.bid = xb; X.ask = xa; const tt = num(x.tick_time, 1e9, 4e9); if (tt != null) X.tickAt = Math.round((tt - off) * 1000); }
      const xbars = x.bars && typeof x.bars === 'object' ? x.bars : {};
      for (const tf of TFS) {
        const arr = xbars[String(tf)];
        if (!Array.isArray(arr) || !arr.length) continue;
        if (arr.length > 1000) throw bad('Too many candles in one request (max 1000 per timeframe).');
        const ok = [];
        for (const a of arr) { const v = parseBar(a, off); if (v) ok.push(v); else dropped++; }
        if (ok.length) { await saveBars(acc.id, xs, tf, ok); saved += ok.length; const last = ok.reduce((m, v) => (v[0] > m[0] ? v : m)); if (!X.lastClosed[tf] || last[0] >= X.lastClosed[tf][0]) X.lastClosed[tf] = last.slice(0, 6); changed = true; }
      }
      const xf = x.forming && typeof x.forming === 'object' ? x.forming : {};
      for (const tf of TFS) { const v = parseBar(xf[String(tf)], off); if (v) { X.forming[tf] = v.slice(0, 6); changed = true; } }
      if (x.history_done != null) { const tf = Math.round(num(x.history_done, 1, 1440) || 0); if (TFS.includes(tf)) X.historyDone[tf] = new Date().toISOString(); }
    }
    const w = await W.ingest(acc, b, off);
    if (w.quotes) changed = true;
    if (changed) bump(st);
    await persist(acc.id, st, !st.row || b.history_done != null || saved > 0);
    // keep M1 to a rolling window
    if (saved && Math.random() < 0.02) db.q('DELETE FROM chart_bars WHERE account_id = $1 AND tf = 1 AND t < $2', [acc.id, Math.floor(Date.now() / 1000) - M1_KEEP_DAYS * 86400]).catch(() => {});
    json(res, 200, { ok: true, saved, dropped, server_time: Math.floor(Date.now() / 1000), ...w.reply });
  });

  /* ---------- the member's chart ---------- */
  const LIMITS = { 1: 1500, 5: 1500, 15: 1200, 30: 1000, 60: 1000, 240: 700, 1440: 400 };
  const FALLBACK_LIMITS = { 5: 1500, 15: 1200, 30: 1000, 60: 900, 240: 500, 1440: 200 };

  function quoteOf(st, eng, spec) {
    if (st && st.receivedAt && st.bid != null) {
      return { source: 'feed', bid: st.bid, ask: st.ask, point: st.point, digits: st.digits, tickAt: st.tickAt ? new Date(st.tickAt).toISOString() : null,
        receivedAt: new Date(st.receivedAt).toISOString(), movedAt: st.movedAt ? new Date(st.movedAt).toISOString() : null, brokerConnected: st.brokerConnected ?? null };
    }
    const q = eng && eng.last_quote;
    if (q && q.bid != null) {
      return { source: 'trader', bid: Number(q.bid), ask: Number(q.ask), point: spec && spec.point ? Number(spec.point) : null, digits: spec && spec.digits != null ? spec.digits : 5,
        tickAt: null, receivedAt: q.at, movedAt: q.moved_at || null };
    }
    return null;
  }

  // M5 history grouped into a larger timeframe on the broker's own clock (H4 and D1 start where MT5 starts them).
  async function fallbackBars(acc, symbol, off, tf, before, n, formingM5) {
    const sec = tf * 60;
    const lastT = (await db.q('SELECT max(t) AS t FROM candles WHERE account_id = $1 AND symbol = $2', [acc.id, symbol])).rows[0].t;
    if (lastT == null) return [];
    let end = before ? before + off : Number(lastT) + 300;
    if (formingM5 && !before) end = Math.max(end, formingM5[0] + off + 300);
    const span = Math.ceil(n * sec * 1.45) + 3 * 86400; // weekends have no candles
    const r = await db.q(`SELECT (t / $3) * $3 AS b, (array_agg(o ORDER BY t))[1] AS o, max(h) AS h, min(l) AS l, (array_agg(c ORDER BY t DESC))[1] AS c
      FROM candles WHERE account_id = $1 AND symbol = $2 AND t >= $4 AND t < $5 GROUP BY 1 ORDER BY 1`, [acc.id, symbol, sec, end - span, end]);
    let out = r.rows.map((x) => [Number(x.b), Number(x.o), Number(x.h), Number(x.l), Number(x.c), null]);
    if (formingM5 && !before) {
      const fb = Math.floor((formingM5[0] + off) / sec) * sec, last = out[out.length - 1];
      if (last && last[0] === fb) { last[2] = Math.max(last[2], formingM5[2]); last[3] = Math.min(last[3], formingM5[3]); last[4] = formingM5[4]; }
      else if (!last || fb > last[0]) out.push([fb, formingM5[1], formingM5[2], formingM5[3], formingM5[4], null]);
    }
    out = out.slice(-n).map((x) => [x[0] - off, x[1], x[2], x[3], x[4], x[5]]);
    return out;
  }

  async function chartData(u, tf, before, small, req, want) {
    const acc = await primaryAccount(u, req);
    const st = await liveOf(acc.id);
    if (want && want !== st.symbol) return otherData(acc, st, want, tf, before, small);
    const eng = (await db.q('SELECT symbol, last_quote, last_poll_at FROM engine_settings WHERE account_id = $1', [acc.id])).rows[0] || null;
    const feedSymbol = st.symbol || null;
    const spRow = (await db.q('SELECT symbol, spec, gmt_offset FROM symbol_specs WHERE account_id = $1 ORDER BY (symbol = $2) DESC, (symbol LIKE $3) DESC, updated_at DESC LIMIT 1', [acc.id, feedSymbol || (eng && eng.symbol) || '', ((eng && eng.symbol) || '') + '%'])).rows[0] || null;
    const symbol = feedSymbol || (spRow && spRow.symbol) || (eng && eng.symbol) || null;
    const feedAlive = !!(st.receivedAt && Date.now() - st.receivedAt < 120000);
    const n = small ? 3 : LIMITS[tf];
    let bars = [], source = null, forming = null;
    if (feedSymbol) {
      const r = await db.q(`SELECT t, o, h, l, c, tv, sp FROM (SELECT * FROM chart_bars WHERE account_id = $1 AND symbol = $2 AND tf = $3 ${before ? 'AND t < $5' : ''} ORDER BY t DESC LIMIT $4) x ORDER BY t`,
        before ? [acc.id, feedSymbol, tf, n, before] : [acc.id, feedSymbol, tf, n]);
      if (r.rowCount >= (small || before ? 1 : 30) || tf === 1) {
        bars = r.rows.map((x) => [Number(x.t), Number(x.o), Number(x.h), Number(x.l), Number(x.c), Number(x.tv), x.sp]);
        source = 'feed';
        // A candle the Chart Feed missed (MT5 asleep or offline for a moment) is filled from the same broker's M5 candles that the
        // TEMPOFX Trader sent, so the chart and its RSI/EMA/ATR match MT5. M1 cannot be rebuilt from M5, so it is left as sent.
        if (tf >= 5 && bars.length > 1 && spRow && spRow.symbol === feedSymbol) {
          const sec = tf * 60;
          let gap = false; for (let i = 1; i < bars.length && !gap; i++) { const d = bars[i][0] - bars[i - 1][0]; if (d > sec && d < 2 * 86400) gap = true; }
          if (gap) {
            const first = bars[0][0], last = bars[bars.length - 1][0];
            const fb = await fallbackBars(acc, feedSymbol, spRow.gmt_offset || 0, tf, last + sec, bars.length + 60, null);
            const have = new Set(bars.map((b) => b[0]));
            const add = fb.filter((x) => x[0] > first && x[0] < last && !have.has(x[0])).map((x) => [x[0], x[1], x[2], x[3], x[4], null, null]);
            if (add.length) bars = bars.concat(add).sort((a, b) => a[0] - b[0]);
          }
        }
        const f = st.forming[tf];
        if (!before && f && (!bars.length || f[0] > bars[bars.length - 1][0])) forming = f;
      }
    }
    if (!source && tf !== 1 && spRow) {
      const q = eng && eng.last_quote, fm5 = q && q.forming && Array.isArray(q.forming.m5) ? q.forming.m5 : null;
      const recent = q && q.at && Date.now() - new Date(q.at).getTime() < 15 * 60000;
      bars = await fallbackBars(acc, spRow.symbol, spRow.gmt_offset || 0, tf, before, small ? 3 : FALLBACK_LIMITS[tf], recent ? fm5 : null);
      source = bars.length ? 'history' : null;
      // the newest grouped bar is still forming while its period has not ended
      if (!before && bars.length) { const last = bars[bars.length - 1]; if (last[0] + tf * 60 > Date.now() / 1000) forming = bars.pop(); }
    }
    const spec = spRow && spRow.spec;
    const key = (await db.q(`SELECT hint, created_at, last_used_at FROM bridge_tokens WHERE account_id = $1 AND scope = 'chart' AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`, [acc.id])).rows[0] || null;
    return {
      now: new Date().toISOString(), tf, symbol, source,
      digits: st.digits || (spec && spec.digits) || 5,
      bars, forming, hasMore: bars.length >= n,
      quote: quoteOf(feedSymbol ? st : null, eng, spec),
      ind: source === 'feed' ? st.ind[tf] || null : null,
      feed: { connected: !!feedSymbol, alive: feedAlive, receivedAt: st.receivedAt ? new Date(st.receivedAt).toISOString() : null, version: st.version || null, key: key ? { hint: key.hint, created_at: key.created_at, last_used_at: key.last_used_at } : null, historyDone: st.historyDone || {} },
      trader: { lastPollAt: eng && eng.last_poll_at },
      market: { open: Market.isOpen(Date.now()) },
      ver: st.ver,
    };
  }
  // Another instrument from Market Watch: MT5's own candles for it, sent by the Chart Feed once a member opens it.
  async function otherData(acc, st, sym, tf, before, small) {
    const sp = await W.symbolOf(acc.id, sym);
    if (!sp) throw new HttpError(404, 'This instrument is not offered on your broker account.');
    W.wantChart(acc.id, sym);
    const n = small ? 3 : LIMITS[tf];
    const r = await db.q(`SELECT t, o, h, l, c, tv, sp FROM (SELECT * FROM chart_bars WHERE account_id = $1 AND symbol = $2 AND tf = $3 ${before ? 'AND t < $5' : ''} ORDER BY t DESC LIMIT $4) x ORDER BY t`,
      before ? [acc.id, sym, tf, n, before] : [acc.id, sym, tf, n]);
    const bars = r.rows.map((x) => [Number(x.t), Number(x.o), Number(x.h), Number(x.l), Number(x.c), Number(x.tv), x.sp]);
    const X = st.x && st.x.symbol === sym ? st.x : null;
    let forming = null;
    if (!before && X && X.forming[tf] && (!bars.length || X.forming[tf][0] > bars[bars.length - 1][0])) forming = X.forming[tf];
    const q = await W.quoteOf(acc.id, sym), dg = sp.digits != null ? sp.digits : 5;
    const quote = X && X.bid != null ? { source: 'feed', bid: X.bid, ask: X.ask, point: X.point, digits: dg, tickAt: X.tickAt ? new Date(X.tickAt).toISOString() : null, receivedAt: new Date(X.receivedAt).toISOString(), movedAt: X.movedAt ? new Date(X.movedAt).toISOString() : null }
      : q && q.bid != null ? { source: 'feed', bid: Number(q.bid), ask: Number(q.ask), point: Number(sp.point) || 10 ** -dg, digits: dg, tickAt: q.tick_at, receivedAt: q.received_at, movedAt: null } : null;
    const key = (await db.q(`SELECT hint, created_at, last_used_at FROM bridge_tokens WHERE account_id = $1 AND scope = 'chart' AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`, [acc.id])).rows[0] || null;
    const feedAlive = !!(st.receivedAt && Date.now() - st.receivedAt < 120000);
    return { now: new Date().toISOString(), tf, symbol: sym, other: true, description: sp.description, cat: sp.category, source: bars.length ? 'feed' : null, digits: dg, bars, forming, hasMore: bars.length >= n, quote, ind: null,
      message: bars.length ? null : (feedAlive ? `Loading ${sym} candles from your MT5 Chart Feed. This takes about a minute the first time.` : 'The TEMPOFX Chart Feed is not sending right now. Open MT5 on your computer to load this instrument.'),
      feed: { connected: !!st.symbol, alive: feedAlive, receivedAt: st.receivedAt ? new Date(st.receivedAt).toISOString() : null, version: st.version || null, key: key ? { hint: key.hint, created_at: key.created_at, last_used_at: key.last_used_at } : null, historyDone: X ? X.historyDone : {} },
      trader: {}, market: { open: Market.isOpen(Date.now()) }, ver: st.ver };
  }
  const symParam = (url) => { const v = url.searchParams.get('symbol'); if (!v) return null; if (!W.SYM.test(v)) throw bad('Invalid symbol.'); return v; };
  const tfOf = (url) => { const tf = parseInt(url.searchParams.get('tf') || '15', 10); if (!TFS.includes(tf)) throw bad('Unknown timeframe.'); return tf; };

  route('GET', /^\/api\/chart\/bars$/, async (req, res) => {
    const u = await requireUser(req);
    limit('cbars:' + u.id, 240, 60 * 1000);
    const url = new URL(req.url, 'http://x');
    const tf = tfOf(url), before = parseInt(url.searchParams.get('before') || '0', 10) || 0;
    json(res, 200, await chartData(u, tf, before > 1e9 ? before : 0, url.searchParams.get('tail') === '1', req, symParam(url)));
  });

  // Live updates: answers as soon as the Chart Feed sends something new (or after 20 s with no change).
  route('GET', /^\/api\/chart\/live$/, async (req, res) => {
    const u = await requireUser(req);
    limit('clive:' + u.id, 400, 60 * 1000);
    const url = new URL(req.url, 'http://x');
    const tf = tfOf(url), ver = parseInt(url.searchParams.get('ver') || '0', 10) || 0;
    const acc = await primaryAccount(u, req);
    const st = await liveOf(acc.id);
    if (!st.symbol) return json(res, 200, { mode: 'poll', ver: st.ver });
    const want = symParam(url), other = want && want !== st.symbol;
    if (other) W.wantChart(acc.id, want);
    if (st.ver === ver) {
      await new Promise((resolve) => {
        const done = () => { clearTimeout(timer); st.waiters.delete(done); resolve(); };
        const timer = setTimeout(done, LONGPOLL_MS);
        st.waiters.add(done);
        res.on('close', done);
      });
      if (res.writableEnded || res.destroyed) return;
    }
    if (other) {
      const X = st.x && st.x.symbol === want ? st.x : null;
      return json(res, 200, { mode: 'live', now: new Date().toISOString(), ver: st.ver, tf, symbol: want,
        quote: X && X.bid != null ? { source: 'feed', bid: X.bid, ask: X.ask, point: X.point, digits: X.digits, tickAt: X.tickAt ? new Date(X.tickAt).toISOString() : null, receivedAt: new Date(X.receivedAt).toISOString(), movedAt: X.movedAt ? new Date(X.movedAt).toISOString() : null } : null,
        forming: X ? X.forming[tf] || null : null, lastClosed: X ? X.lastClosed[tf] || null : null, ind: null,
        feed: { alive: !!(st.receivedAt && Date.now() - st.receivedAt < 120000), receivedAt: st.receivedAt ? new Date(st.receivedAt).toISOString() : null } });
    }
    json(res, 200, { mode: 'live', now: new Date().toISOString(), ver: st.ver, tf, symbol: st.symbol,
      quote: quoteOf(st, null, null), forming: st.forming[tf] || null, lastClosed: st.lastClosed[tf] || null, ind: st.ind[tf] || null,
      feed: { alive: !!(st.receivedAt && Date.now() - st.receivedAt < 120000), receivedAt: st.receivedAt ? new Date(st.receivedAt).toISOString() : null } });
  });

  /* ---------- drawings: each member's own ---------- */
  const T = (v) => { const x = Math.round(Number(v)); return x > 1e9 && x < 4e9 ? x : null; };
  const P = (v) => { const x = Number(v); return isFinite(x) && x > 0 && x < 1e7 ? x : null; };
  function cleanDrawing(kind, d) {
    if (!KINDS.includes(kind)) throw bad('Unknown drawing type.');
    if (!d || typeof d !== 'object') throw bad('Missing drawing data.');
    const out = { color: COLORS.test(String(d.color || '')) ? String(d.color) : '#3B82F6' };
    const need = (k, f) => { const v = f(d[k]); if (v == null) throw bad(`Invalid drawing point (${k}).`); out[k] = v; };
    if (kind === 'hline') need('p', P);
    else if (kind === 'zone') { need('p1', P); need('p2', P); }
    else if (kind === 'text') { need('t', T); need('p', P); const s = String(d.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 140); if (!s) throw bad('Write some text for the note.'); out.text = s; }
    else { need('t1', T); need('p1', P); need('t2', T); need('p2', P); }
    if (d.label != null && kind !== 'text') { const s = String(d.label).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40); if (s) out.label = s; }
    if (kind === 'trend' && d.extend === true) out.extend = true;
    return out;
  }
  const symOf = (v) => { const s = String(v || ''); if (!/^[A-Za-z0-9._#-]{3,40}$/.test(s)) throw bad('Invalid symbol.'); return s; };
  const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const out = (r) => ({ id: r.id, symbol: r.symbol, kind: r.kind, data: r.data, created_at: r.created_at, updated_at: r.updated_at });

  route('GET', /^\/api\/chart\/drawings$/, async (req, res) => {
    const u = await requireUser(req);
    const symbol = symOf(new URL(req.url, 'http://x').searchParams.get('symbol'));
    const r = await db.q('SELECT * FROM chart_drawings WHERE user_id = $1 AND symbol = $2 ORDER BY created_at', [u.id, symbol]);
    json(res, 200, { items: r.rows.map(out) });
  });
  route('POST', /^\/api\/chart\/drawings$/, async (req, res) => {
    const u = await requireUser(req);
    limit('cdraw:' + u.id, 240, 60 * 60 * 1000);
    const b = await readJson(req);
    const symbol = symOf(b.symbol), kind = String(b.kind || ''), data = cleanDrawing(kind, b.data);
    const n = (await db.q('SELECT count(*)::int AS n FROM chart_drawings WHERE user_id = $1 AND symbol = $2', [u.id, symbol])).rows[0].n;
    if (n >= MAX_DRAWINGS) throw bad(`You can keep up to ${MAX_DRAWINGS} drawings per symbol. Delete some first.`);
    const r = await db.q('INSERT INTO chart_drawings (user_id, symbol, kind, data) VALUES ($1, $2, $3, $4) RETURNING *', [u.id, symbol, kind, JSON.stringify(data)]);
    json(res, 201, { item: out(r.rows[0]) });
  });
  route('PUT', /^\/api\/chart\/drawings\/([^/]+)$/, async (req, res, m) => {
    const u = await requireUser(req);
    limit('cdrawu:' + u.id, 600, 60 * 60 * 1000);
    if (!ID.test(m[1])) throw new HttpError(404, 'Drawing not found.');
    const cur = (await db.q('SELECT * FROM chart_drawings WHERE id = $1 AND user_id = $2', [m[1], u.id])).rows[0];
    if (!cur) throw new HttpError(404, 'Drawing not found.');
    const b = await readJson(req);
    const data = cleanDrawing(cur.kind, b.data);
    const r = await db.q('UPDATE chart_drawings SET data = $3, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING *', [m[1], u.id, JSON.stringify(data)]);
    json(res, 200, { item: out(r.rows[0]) });
  });
  route('DELETE', /^\/api\/chart\/drawings\/([^/]+)$/, async (req, res, m) => {
    const u = await requireUser(req);
    if (!ID.test(m[1])) throw new HttpError(404, 'Drawing not found.');
    const r = await db.q('DELETE FROM chart_drawings WHERE id = $1 AND user_id = $2', [m[1], u.id]);
    if (!r.rowCount) throw new HttpError(404, 'Drawing not found.');
    json(res, 200, { ok: true });
  });
  route('DELETE', /^\/api\/chart\/drawings$/, async (req, res) => {
    const u = await requireUser(req);
    const symbol = symOf(new URL(req.url, 'http://x').searchParams.get('symbol'));
    const r = await db.q('DELETE FROM chart_drawings WHERE user_id = $1 AND symbol = $2', [u.id, symbol]);
    json(res, 200, { ok: true, deleted: r.rowCount });
  });

  return { TFS };
};
