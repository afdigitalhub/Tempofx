'use strict';
/*
 * Private research runner. Picks up research_runs rows (created by the operator in the database), replays strategies on the
 * member's own stored broker candles with the backtester, and saves the comparison. Nothing here can approve or change a bot.
 * spec: { from, to, warmupDays, equity, commissionPerLot, slippage:{entryPips,stopPips}, risk:{...}, runs:[{ label, strategy:'v1'|'v2', params }] }
 */
const BT = require('./backtest');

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
        const spec = (await db.q('SELECT * FROM symbol_specs WHERE account_id = $1 ORDER BY updated_at DESC LIMIT 1', [row.account_id])).rows[0];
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
          results.push({ label: r.label || r.strategy, strategy: r.strategy || 'v1', ms: Date.now() - t0, ...trim(out) });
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
