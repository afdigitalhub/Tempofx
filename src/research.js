'use strict';
/*
 * Private research runner. Picks up research_runs rows (created by the operator in the database), replays strategies on the
 * member's own stored broker candles with the backtester, and saves the comparison. Nothing here can approve or change a bot.
 * spec: { from, to, warmupDays, equity, commissionPerLot, slippage:{entryPips,stopPips}, risk:{...}, runs:[{ label, strategy:'v1'|'v2', params }] }
 */
const BT = require('./backtest');

// Extra evidence computed from the trades (no strategy changes): swap exposure, buy/sell split, quarters, and a
// resampling test that reorders trade results many times to show how deep a drawdown could realistically be.
const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short' });
function tradingDay(ms) { // Forex trading day starts at 17:00 New York (the daily rollover, when swap is charged)
  const o = {}; for (const x of nyFmt.formatToParts(new Date(ms))) o[x.type] = x.value;
  const d = Date.UTC(+o.year, +o.month - 1, +o.day) / 86400000; return +o.hour >= 17 ? d + 1 : d;
}
function evidence(r, equity) {
  const T = r.trades || [], all = r.tradeCount || T.length;
  let nights = 0, swapNights = 0, held = 0;
  for (const t of T) {
    const a = tradingDay(+new Date(t.open)), b = tradingDay(+new Date(t.close));
    if (b > a) { held++; nights += b - a; for (let d = a; d < b; d++) swapNights += new Date(d * 86400000).getUTCDay() === 3 ? 3 : 1; } // the rollover that ends Wednesday's trading day (17:00 NY Wed) usually counts 3 nights
  }
  const grp = (f) => { const m = {}; for (const t of T) { const k = f(t), x = m[k] || (m[k] = { n: 0, wins: 0, net: 0, gw: 0, gl: 0 }); x.n++; if (t.net > 0) { x.wins++; x.gw += t.net; } else x.gl -= t.net; x.net = Math.round((x.net + t.net) * 100) / 100; } for (const k in m) { m[k].pf = m[k].gl ? Math.round((m[k].gw / m[k].gl) * 100) / 100 : null; delete m[k].gw; delete m[k].gl; } return m; };
  const nets = T.map((t) => t.net), dds = [];
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let k = 0; k < 2000 && nets.length; k++) { let bal = equity, peak = equity, dd = 0; for (let i = 0; i < nets.length; i++) { bal += nets[Math.floor(rnd() * nets.length)]; peak = Math.max(peak, bal); dd = Math.max(dd, (peak - bal) / peak * 100); } dds.push(dd); }
  dds.sort((x, y) => x - y);
  const pct = (q) => (dds.length ? Math.round(dds[Math.min(dds.length - 1, Math.floor(q * dds.length))] * 100) / 100 : null);
  return { tradesAnalysed: T.length, tradesTotal: all, heldOverRollover: held, rolloverNights: nights, swapNights,
    bySide: grp((t) => t.side), byQuarter: grp((t) => { const d = new Date(t.close); return d.getUTCFullYear() + '-Q' + (Math.floor(d.getUTCMonth() / 3) + 1); }),
    resampledDrawdown: { median: pct(0.5), p95: pct(0.95), worst: pct(0.999) } };
}

module.exports = function research({ db }) {
  let busy = false;
  const trim = (r) => ({ ...r, trades: (r.trades || []).slice(-150), curve: (r.curve || []).filter((_, i, a) => a.length <= 300 || i % Math.ceil(a.length / 300) === 0 || i === a.length - 1) });
  async function step() {
    if (busy) return; busy = true;
    try {
      const row = (await db.q(`UPDATE research_runs SET status = 'running', started_at = now() WHERE id = (SELECT id FROM research_runs WHERE status = 'pending' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`)).rows[0];
      if (!row) return;
      try {
        const sp = row.spec || {};
        const spec = (await db.q(`SELECT s.* FROM symbol_specs s LEFT JOIN engine_settings e ON e.account_id = s.account_id WHERE s.account_id = $1 ORDER BY (s.symbol LIKE coalesce(e.symbol, '') || '%') DESC, s.updated_at DESC LIMIT 1`, [row.account_id])).rows[0];
        if (!spec) throw new Error('No symbol details for this account yet');
        const off = spec.gmt_offset || 0, from = sp.from ? Date.parse(sp.from) : 0, to = sp.to ? Date.parse(sp.to) : Date.now();
        const warm = (sp.warmupDays == null ? 45 : +sp.warmupDays) * 86400;
        const lo = from ? Math.floor(from / 1000) + off - warm : 0, hi = Math.floor(to / 1000) + off;
        const rows = (await db.q('SELECT t, o, h, l, c, s FROM candles WHERE account_id = $1 AND symbol = $2 AND t >= $3 AND t <= $4 ORDER BY t', [row.account_id, spec.symbol, lo, hi])).rows;
        const m5 = rows.map((x) => ({ t: +x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, s: +x.s }));
        const base = { equity: sp.equity || 10000, commissionPerLot: sp.commissionPerLot || 0, tz: sp.tz || 'Africa/Accra', gmtOffset: off, symbol: spec.symbol,
          slippage: sp.slippage || { entryPips: 0, stopPips: 0 }, tradeFrom: sp.from || null, tradeTo: sp.to || null };
        const results = [];
        for (const r of sp.runs || []) {
          const t0 = Date.now();
          const out = BT.run({ m5, spec: spec.spec, params: r.params || {}, risk: { ...(sp.risk || {}), ...(r.risk || {}) }, opts: { ...base, strategy: r.strategy || 'v1' } });
          const ev = evidence(out, base.equity);
          results.push({ label: r.label || r.strategy, strategy: r.strategy || 'v1', ms: Date.now() - t0, evidence: ev, ...trim(out) });
        }
        const data = { symbol: spec.symbol, candles: m5.length, first: m5.length ? new Date((m5[0].t - off) * 1000).toISOString() : null, last: m5.length ? new Date((m5[m5.length - 1].t - off) * 1000).toISOString() : null };
        await db.q(`UPDATE research_runs SET status = 'done', result = $2, finished_at = now() WHERE id = $1`, [row.id, JSON.stringify({ data, results })]);
      } catch (e) {
        await db.q(`UPDATE research_runs SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`, [row.id, String(e && e.stack || e).slice(0, 800)]);
      }
    } catch (e) { console.error('Research runner', e.message); } finally { busy = false; }
  }
  setInterval(step, 15000).unref();
  setTimeout(step, 5000).unref();
  return { step };
};
module.exports.evidence = evidence;
