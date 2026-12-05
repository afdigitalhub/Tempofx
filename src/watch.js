'use strict';
/*
 * Market Watch (final scope, stage 1): every instrument the member's own broker account offers, with MT5's own Bid/Ask.
 *
 * Source: the read-only TEMPOFX Chart Feed 1.2+ sends, inside its normal requests,
 *   - catalog: MT5's full symbol list for that account (name, description, group path, digits, contract size, tick size/value,
 *     volume limits, trade mode, currencies), in parts, at start and every few hours;
 *   - quotes: Bid, Ask, tick time, today's open/high/low and session state for the symbols in MT5's own Market Watch.
 * TEMPOFX answers with `want` (favourites MT5 should add to its Market Watch so they receive prices) and `chart`
 * (another instrument a member opened on the Chart page). Nothing is invented: no symbol, price or session appears unless
 * that account's MT5 sent it. Nothing here can trade.
 */
const SYM = /^[A-Za-z0-9._#&+-]{1,40}$/;
const CCY = new Set('USD EUR GBP JPY CHF CAD AUD NZD SEK NOK DKK PLN HUF CZK TRY ZAR MXN SGD HKD CNH RUB ILS THB INR BRL KRW TWD AED SAR KES NGN GHS KWD QAR BHD OMR JOD IDR MYR PHP CLP COP ARS RON BGN ISK'.split(' '));
const MAJ = new Set(['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD']);
const G8 = new Set(['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD']);
const CATS = ['forex_major', 'forex_minor', 'forex_exotic', 'metal', 'index', 'energy', 'crypto', 'stock', 'other'];
const MAX_FAV = 60, MAX_CATALOG = 300, MAX_QUOTES = 250;
const CHART_WANT_MS = 10 * 60 * 1000;

// Category from MT5's own group path first, then the symbol's name. Pairs of two known currencies are Forex.
function classify(sym, path) {
  const core = String(sym).toUpperCase().replace(/[^A-Z0-9]/g, ''), p = String(path || '').toLowerCase();
  if (/crypto/.test(p) || /^(BTC|ETH|LTC|XRP|BCH|ADA|DOGE|SOL|DOT|BNB|XLM|TRX|AVAX|SHIB|MATIC|UNI|TON|LINK)/.test(core)) return 'crypto';
  if (/metal/.test(p) || /^(XAU|XAG|XPT|XPD)/.test(core)) return 'metal';
  if (/energ|oil/.test(p) || /^(USOIL|UKOIL|XTI|XBR|XNG|WTI|BRENT|NGAS)/.test(core)) return 'energy';
  if (/indic|index/.test(p) || /^(US30|US500|USTEC|US100|NAS100|SPX500|DE30|DE40|GER40|UK100|FR40|JP225|HK50|AUS200|STOXX50|EU50|CN50|IN50)/.test(core)) return 'index';
  if (/stock|share|equit/.test(p)) return 'stock';
  const b = core.slice(0, 3), q = core.slice(3, 6);
  if (core.length >= 6 && CCY.has(b) && CCY.has(q) && b !== q) {
    if (MAJ.has(b + q)) return 'forex_major';
    return G8.has(b) && G8.has(q) ? 'forex_minor' : 'forex_exotic';
  }
  if (/forex|fx/.test(p)) return 'forex_exotic';
  return 'other';
}

module.exports = function register(ctx) {
  const { route, db, json, readJson, bad, limit, requireUser, primaryAccount } = ctx;
  const num = (v, min, max) => { const x = Number(v); return isFinite(x) && x >= min && x <= max ? x : null; };
  const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const catStart = new Map();   // account → when the current catalog refresh began (symbols not seen again are removed)
  const chartWant = new Map();  // account → { symbol, at } another instrument a member opened on the Chart page

  /* ---------- from the Chart Feed ---------- */
  async function ingest(acc, b, off) {
    let quotes = 0, symbols = 0;
    const cat = b.catalog && typeof b.catalog === 'object' ? b.catalog : null;
    if (cat && Array.isArray(cat.items)) {
      if (cat.items.length > MAX_CATALOG) throw bad('Too many symbols in one request.');
      if (cat.first) catStart.set(acc.id, new Date());
      const rows = [];
      for (const a of cat.items) {
        if (!Array.isArray(a) || !SYM.test(String(a[0] || ''))) continue;
        const s = String(a[0]), path = str(a[2], 200);
        rows.push([s, str(a[1], 200), path, classify(s, path), Math.round(num(a[3], 0, 10) ?? 5), num(a[4], 1e-10, 1e4), num(a[5], 0, 1e12), num(a[6], 0, 1e6), num(a[7], 0, 1e9),
          num(a[8], 0, 1e9), num(a[9], 0, 1e12), num(a[10], 0, 1e9), Math.round(num(a[11], 0, 4) ?? 0), str(a[12], 10) || null, str(a[13], 10) || null, str(a[14], 10) || null, a[15] === 1 || a[15] === true]);
      }
      if (rows.length) {
        const uniq = [...new Map(rows.map((r) => [r[0], r])).values()]; rows.length = 0; rows.push(...uniq); // one row per symbol
        const col = (k) => rows.map((r) => r[k]);
        await db.q(`INSERT INTO market_symbols (account_id, symbol, description, path, category, digits, point, contract, tick_size, tick_value, vol_min, vol_max, vol_step, trade_mode, base_ccy, profit_ccy, margin_ccy, in_watch, updated_at)
          SELECT $1::uuid, * , now() FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::int[], $7::numeric[], $8::numeric[], $9::numeric[], $10::numeric[], $11::numeric[], $12::numeric[], $13::numeric[], $14::int[], $15::text[], $16::text[], $17::text[], $18::boolean[])
          ON CONFLICT (account_id, symbol) DO UPDATE SET description = EXCLUDED.description, path = EXCLUDED.path, category = EXCLUDED.category, digits = EXCLUDED.digits, point = EXCLUDED.point,
            contract = EXCLUDED.contract, tick_size = EXCLUDED.tick_size, tick_value = EXCLUDED.tick_value, vol_min = EXCLUDED.vol_min, vol_max = EXCLUDED.vol_max, vol_step = EXCLUDED.vol_step,
            trade_mode = EXCLUDED.trade_mode, base_ccy = EXCLUDED.base_ccy, profit_ccy = EXCLUDED.profit_ccy, margin_ccy = EXCLUDED.margin_ccy, in_watch = EXCLUDED.in_watch, updated_at = now()`,
          [acc.id, ...Array.from({ length: 17 }, (_, k) => col(k))]);
        symbols = rows.length;
      }
      if (cat.done && catStart.has(acc.id)) {
        // a symbol the broker no longer offers on this account disappears (favourites of it too)
        await db.q('DELETE FROM market_symbols WHERE account_id = $1 AND updated_at < $2', [acc.id, catStart.get(acc.id)]);
        catStart.delete(acc.id);
      }
    }
    if (Array.isArray(b.quotes)) {
      if (b.quotes.length > MAX_QUOTES) throw bad('Too many quotes in one request.');
      const rows = [];
      for (const a of b.quotes) {
        if (!Array.isArray(a) || !SYM.test(String(a[0] || ''))) continue;
        const bid = num(a[1], 0, 1e9), ask = num(a[2], 0, 1e9), tt = num(a[3], 1e9, 4e9);
        if (!(bid > 0) || !(ask >= bid)) continue;
        // day open: from MT5's own daily change % (a[8]) when sent, so MT5 never has to download daily history for it
        const chg = num(a[8], -99, 1000), dayOpen = num(a[4], 0, 1e9) || (chg != null ? bid / (1 + chg / 100) : null);
        rows.push([String(a[0]), bid, ask, tt != null ? new Date((tt - off) * 1000) : null, dayOpen, num(a[5], 0, 1e9) || null, num(a[6], 0, 1e9) || null, a[7] === 1 ? true : a[7] === 0 ? false : null]);
      }
      if (rows.length) {
        const uniq = [...new Map(rows.map((r) => [r[0], r])).values()]; rows.length = 0; rows.push(...uniq); // one row per symbol
        const col = (k) => rows.map((r) => r[k]);
        await db.q(`INSERT INTO market_quotes (account_id, symbol, bid, ask, tick_at, day_open, day_high, day_low, in_session, received_at)
          SELECT $1::uuid, *, now() FROM unnest($2::text[], $3::numeric[], $4::numeric[], $5::timestamptz[], $6::numeric[], $7::numeric[], $8::numeric[], $9::boolean[])
          ON CONFLICT (account_id, symbol) DO UPDATE SET bid = EXCLUDED.bid, ask = EXCLUDED.ask, tick_at = COALESCE(EXCLUDED.tick_at, market_quotes.tick_at),
            day_open = COALESCE(EXCLUDED.day_open, market_quotes.day_open), day_high = COALESCE(EXCLUDED.day_high, market_quotes.day_high),
            day_low = COALESCE(EXCLUDED.day_low, market_quotes.day_low), in_session = EXCLUDED.in_session, received_at = now()`,
          [acc.id, ...Array.from({ length: 8 }, (_, k) => col(k))]);
        quotes = rows.length;
      }
    }
    // What TEMPOFX asks MT5 for in the reply
    const reply = {};
    const want = (await db.q(`SELECT f.symbol FROM market_favourites f JOIN market_symbols s ON s.account_id = f.account_id AND s.symbol = f.symbol
      LEFT JOIN market_quotes q ON q.account_id = f.account_id AND q.symbol = f.symbol
      WHERE f.account_id = $1 AND s.trade_mode <> 0 AND (q.received_at IS NULL OR q.received_at < now() - interval '3 minutes') GROUP BY f.symbol LIMIT 20`, [acc.id])).rows.map((r) => r.symbol);
    const cw = chartWant.get(acc.id);
    if (cw && Date.now() - cw.at < CHART_WANT_MS && !want.includes(cw.symbol)) want.push(cw.symbol);
    if (want.length) reply.want = want;
    if (cw && Date.now() - cw.at < CHART_WANT_MS) reply.chart = cw.symbol;
    else { chartWant.delete(acc.id); reply.chart = ''; }
    if (!(await db.q('SELECT 1 FROM market_symbols WHERE account_id = $1 LIMIT 1', [acc.id])).rowCount && !cat) reply.catalog = 'send';
    return { reply, quotes, symbols };
  }

  async function symbolOf(accId, symbol) {
    return (await db.q('SELECT * FROM market_symbols WHERE account_id = $1 AND symbol = $2', [accId, symbol])).rows[0] || null;
  }
  async function quoteOf(accId, symbol) {
    return (await db.q('SELECT * FROM market_quotes WHERE account_id = $1 AND symbol = $2', [accId, symbol])).rows[0] || null;
  }
  const wantChart = (accId, symbol) => chartWant.set(accId, { symbol, at: Date.now() });

  /* ---------- for the member ---------- */
  function status(s, q, now) {
    if (s.trade_mode === 0) return 'disabled';
    if (!q || q.bid == null) return 'no_price';
    if (q.in_session === false) return 'closed';
    const tick = q.tick_at ? new Date(q.tick_at).getTime() : null;
    if (q.in_session == null && tick && now - tick > 15 * 60000) return 'closed';
    if (s.trade_mode === 3) return 'close_only';
    return 'open';
  }
  const rowOf = (s, q, fav, now) => {
    const pt = Number(s.point) || (s.digits != null ? 10 ** -s.digits : null), bid = q && q.bid != null ? Number(q.bid) : null, ask = q && q.ask != null ? Number(q.ask) : null;
    const open = q && q.day_open != null ? Number(q.day_open) : null;
    return { s: s.symbol, d: s.description, cat: s.category, path: s.path, dg: s.digits, pt, fav: !!fav, tm: s.trade_mode,
      bid, ask, sp: bid != null && pt ? Math.round((ask - bid) / pt) : null, chg: bid != null && open ? Math.round(((bid - open) / open) * 10000) / 100 : null,
      hi: q && q.day_high != null ? Number(q.day_high) : null, lo: q && q.day_low != null ? Number(q.day_low) : null,
      tick: q && q.tick_at, at: q && q.received_at, st: status(s, q, now),
      spec: { contract: s.contract == null ? null : Number(s.contract), tickSize: s.tick_size == null ? null : Number(s.tick_size), tickValue: s.tick_value == null ? null : Number(s.tick_value),
        volMin: s.vol_min == null ? null : Number(s.vol_min), volMax: s.vol_max == null ? null : Number(s.vol_max), volStep: s.vol_step == null ? null : Number(s.vol_step),
        base: s.base_ccy, profit: s.profit_ccy, margin: s.margin_ccy } };
  };

  route('GET', /^\/api\/watch$/, async (req, res) => {
    const u = await requireUser(req);
    limit('watch:' + u.id, 60, 60 * 1000);
    const acc = await primaryAccount(u, req);
    const [S, Q, F, feed] = await Promise.all([
      db.q('SELECT * FROM market_symbols WHERE account_id = $1 ORDER BY symbol', [acc.id]),
      db.q('SELECT * FROM market_quotes WHERE account_id = $1', [acc.id]),
      db.q('SELECT symbol FROM market_favourites WHERE user_id = $1 AND account_id = $2', [u.id, acc.id]),
      db.q('SELECT symbol, feed_version, received_at FROM chart_feed WHERE account_id = $1', [acc.id]),
    ]);
    const qs = new Map(Q.rows.map((q) => [q.symbol, q])), fs = new Set(F.rows.map((f) => f.symbol)), now = Date.now(), f = feed.rows[0];
    json(res, 200, { now: new Date().toISOString(), account: { login: acc.login, server: acc.server, type: acc.account_type },
      feed: f ? { version: f.feed_version, receivedAt: f.received_at, alive: !!(f.received_at && now - new Date(f.received_at).getTime() < 120000), chartSymbol: f.symbol } : null,
      categories: CATS, symbols: S.rows.map((s) => rowOf(s, qs.get(s.symbol), fs.has(s.symbol), now)) });
  });

  // Only what changed since the member's last look (kept small for phones on mobile data).
  route('GET', /^\/api\/watch\/quotes$/, async (req, res) => {
    const u = await requireUser(req);
    limit('watchq:' + u.id, 120, 60 * 1000);
    const acc = await primaryAccount(u, req);
    const since = new Date(new URL(req.url, 'http://x').searchParams.get('since') || 0);
    const r = await db.q(`SELECT q.*, s.point, s.digits, s.trade_mode FROM market_quotes q JOIN market_symbols s ON s.account_id = q.account_id AND s.symbol = q.symbol
      WHERE q.account_id = $1 AND q.received_at > $2`, [acc.id, isNaN(since) ? new Date(0) : since]);
    const f = (await db.q('SELECT received_at FROM chart_feed WHERE account_id = $1', [acc.id])).rows[0], now = Date.now();
    json(res, 200, { now: new Date().toISOString(), alive: !!(f && f.received_at && now - new Date(f.received_at).getTime() < 120000),
      quotes: r.rows.map((q) => { const x = rowOf({ symbol: q.symbol, point: q.point, digits: q.digits, trade_mode: q.trade_mode }, q, false, now); return [x.s, x.bid, x.ask, x.sp, x.chg, x.hi, x.lo, x.st, x.tick]; }) });
  });

  route('POST', /^\/api\/watch\/fav$/, async (req, res) => {
    const u = await requireUser(req);
    limit('watchf:' + u.id, 60, 60 * 1000);
    const b = await readJson(req);
    const acc = await primaryAccount(u, req);
    const symbol = String(b.symbol || '');
    if (!SYM.test(symbol) || !(await symbolOf(acc.id, symbol))) throw bad('This instrument is not offered on your broker account.');
    if (b.on) {
      const n = (await db.q('SELECT count(*)::int AS n FROM market_favourites WHERE user_id = $1 AND account_id = $2', [u.id, acc.id])).rows[0].n;
      if (n >= MAX_FAV) throw bad(`You can keep up to ${MAX_FAV} favourites.`);
      await db.q('INSERT INTO market_favourites (user_id, account_id, symbol) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [u.id, acc.id, symbol]);
    } else await db.q('DELETE FROM market_favourites WHERE user_id = $1 AND account_id = $2 AND symbol = $3', [u.id, acc.id, symbol]);
    json(res, 200, { ok: true, symbol, fav: !!b.on });
  });

  return { ingest, symbolOf, quoteOf, wantChart, classify, SYM };
};
module.exports.classify = classify;
