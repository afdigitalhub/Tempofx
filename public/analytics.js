/*
 * TEMPOFX analytics engine — one implementation used by the browser (pages) and the server (scheduled reports).
 * Input: closed trades and funding flows (deposits/withdrawals). Funding is never counted as trading profit.
 * Everything here describes the past. Nothing here predicts the market or changes trading rules.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TFXA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const r2 = (n) => Math.round((+n || 0) * 100) / 100;
  const T = (d) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

  /* ---------- time zones ---------- */
  const fmtCache = {};
  function parts(date, tz) {
    const f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }));
    const o = {};
    for (const p of f.formatToParts(new Date(T(date)))) o[p.type] = p.value;
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) };
  }
  const validTz = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
  // Minutes the zone is ahead of UTC at that instant.
  function tzOffset(date, tz) {
    const p = parts(date, tz);
    return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(T(date) / 1000) * 1000) / 60000);
  }
  // The real instant of local midnight on y-m-d in the zone.
  function zonedMidnight(y, m, d, tz) {
    const guess = Date.UTC(y, m - 1, d);
    let t = guess - tzOffset(guess, tz) * 60000;
    t = guess - tzOffset(t, tz) * 60000;
    return new Date(t);
  }
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (date, tz) => { const p = parts(date, tz); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
  const monthKey = (date, tz) => { const p = parts(date, tz); return `${p.y}-${pad(p.m)}`; };
  // Start/end of the daily, weekly (Mon–Sun) or monthly period containing `date`, in the zone.
  function periodBounds(type, date, tz) {
    const p = parts(date, tz);
    let start, end;
    if (type === 'daily') {
      start = zonedMidnight(p.y, p.m, p.d, tz);
      const n = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
      end = zonedMidnight(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), tz);
    } else if (type === 'weekly') {
      const back = (p.wd + 6) % 7;
      const s = new Date(Date.UTC(p.y, p.m - 1, p.d - back)), e = new Date(Date.UTC(p.y, p.m - 1, p.d - back + 7));
      start = zonedMidnight(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate(), tz);
      end = zonedMidnight(e.getUTCFullYear(), e.getUTCMonth() + 1, e.getUTCDate(), tz);
    } else {
      start = zonedMidnight(p.y, p.m, 1, tz);
      const e = new Date(Date.UTC(p.y, p.m, 1));
      end = zonedMidnight(e.getUTCFullYear(), e.getUTCMonth() + 1, 1, tz);
    }
    return { start, end };
  }
  // The most recent period of this type that has fully ended before `now`.
  const lastCompleted = (type, now, tz) => periodBounds(type, new Date(periodBounds(type, now, tz).start.getTime() - 1000), tz);

  /* ---------- sessions (by the trade's opening time, GMT) ---------- */
  const SESSIONS = [
    ['asia', 'Asian session', 0, 7, '00:00–07:00 GMT'],
    ['london', 'London session', 7, 12, '07:00–12:00 GMT'],
    ['overlap', 'London–New York overlap', 12, 16, '12:00–16:00 GMT'],
    ['newyork', 'New York session', 16, 21, '16:00–21:00 GMT'],
    ['late', 'Late New York', 21, 24, '21:00–24:00 GMT'],
  ];
  const sessionOf = (d) => { const h = new Date(T(d)).getUTCHours(); return SESSIONS.find((s) => h >= s[2] && h < s[3]); };

  /* ---------- core statistics ---------- */
  function summarize(trades) {
    const n = trades.length, w = trades.filter((t) => t.net > 0), l = trades.filter((t) => t.net <= 0);
    const grossProfit = sum(w, (t) => t.net), grossLoss = sum(l, (t) => t.net);
    let ws = 0, ls = 0, cw = 0, cl = 0;
    for (const t of trades) { if (t.net > 0) { cw++; cl = 0; } else { cl++; cw = 0; } ws = Math.max(ws, cw); ls = Math.max(ls, cl); }
    const withR = trades.filter((t) => t.slp > 0);
    const avgWin = w.length ? grossProfit / w.length : 0, avgLoss = l.length ? grossLoss / l.length : 0;
    const sorted = [...trades].sort((a, b) => b.net - a.net);
    return {
      n, wins: w.length, losses: l.length, winRate: n ? (w.length / n) * 100 : 0,
      grossProfit: r2(grossProfit), grossLoss: r2(grossLoss), net: r2(grossProfit + grossLoss),
      pf: grossLoss ? grossProfit / -grossLoss : null, avgWin: r2(avgWin), avgLoss: r2(avgLoss),
      expectancy: n ? r2((grossProfit + grossLoss) / n) : 0, rr: avgLoss ? avgWin / -avgLoss : null,
      avgR: withR.length ? sum(withR, (t) => t.pips / t.slp) / withR.length : null, rCount: withR.length,
      commission: r2(sum(trades, (t) => t.comm || 0)), swap: r2(sum(trades, (t) => t.swap || 0)), fees: r2(sum(trades, (t) => t.fees || 0)),
      costs: r2(sum(trades, (t) => (t.comm || 0) + (t.swap || 0) + (t.fees || 0))), gross: r2(sum(trades, (t) => t.gross || 0)),
      winStreak: ws, lossStreak: ls, best: sorted[0] || null, worst: sorted[sorted.length - 1] || null,
      noSl: trades.filter((t) => !(t.sl > 0)).length,
    };
  }
  function groupBy(trades, keyFn) {
    const m = new Map();
    for (const t of trades) { const k = keyFn(t); if (!m.has(k)) m.set(k, []); m.get(k).push(t); }
    return [...m.entries()].map(([key, list]) => ({ key, trades: list, ...summarize(list) }));
  }

  /* ---------- balance and drawdown (funding kept apart) ---------- */
  function events(trades, flows) {
    return [...flows.map((f) => ({ t: T(f.t), d: +f.amt, kind: 'flow' })), ...trades.map((t) => ({ t: T(t.close), d: +t.net, kind: 'trade' }))].sort((a, b) => a.t - b.t);
  }
  const balanceAt = (ev, t) => sum(ev.filter((e) => e.t <= T(t)), (e) => e.d);
  // Drawdown measured on trading only: a deposit raises the peak, a withdrawal lowers it, so neither counts as profit or loss.
  function drawdown(ev, from, to, startBalance) {
    const a = from == null ? -Infinity : T(from), b = to == null ? Infinity : T(to);
    let cum = startBalance != null ? startBalance : balanceAt(ev, a === -Infinity ? -Infinity : a - 1);
    let peak = cum, max = 0, maxAbs = 0;
    for (const e of ev) {
      if (e.t < a || e.t > b) continue;
      cum += e.d;
      if (e.kind === 'flow') { peak += e.d; continue; }
      peak = Math.max(peak, cum);
      if (peak > 0) { const dd = (peak - cum) / peak; if (dd > max) { max = dd; maxAbs = peak - cum; } }
    }
    return { max: max * 100, maxAbs: r2(maxAbs), current: peak > 0 ? Math.max(0, ((peak - cum) / peak) * 100) : 0, end: cum };
  }
  function balanceCurve(ev, from) {
    const a = from == null ? -Infinity : T(from);
    let v = a === -Infinity ? 0 : balanceAt(ev, a - 1);
    const pts = a === -Infinity ? [] : [{ t: a, v }];
    for (const e of ev) { if (e.t < a) continue; v += e.d; pts.push({ t: e.t, v: r2(v), kind: e.kind, d: e.d }); }
    return pts;
  }

  /* ---------- reports ---------- */
  // balanceFn(t) may be supplied by the server (exact, from every MT5 deal); otherwise it is rebuilt from trades + flows.
  function report(trades, flows, start, end, opts = {}) {
    const ev = events(trades, flows), a = T(start), b = T(end);
    const bal = opts.balanceFn || ((t) => balanceAt(ev, t));
    const inP = trades.filter((t) => T(t.close) >= a && T(t.close) < b);
    const fl = flows.filter((f) => T(f.t) >= a && T(f.t) < b);
    const s = summarize(inP);
    const startBalance = r2(bal(a - 1)), endBalance = r2(bal(b - 1));
    const dd = drawdown(ev.filter((e) => e.t >= a && e.t < b), null, null, startBalance);
    const pairs = groupBy(inP, (t) => t.sym).map((g) => ({ symbol: g.key, n: g.n, wins: g.wins, losses: g.losses, winRate: g.winRate, net: g.net, pf: g.pf })).sort((x, y) => y.net - x.net);
    const pick = (t) => (t ? { id: String(t.id), symbol: t.sym, side: t.side, lot: t.lot, net: t.net, close: new Date(T(t.close)).toISOString() } : null);
    return {
      start: new Date(a).toISOString(), end: new Date(b).toISOString(), startBalance, endBalance,
      deposits: r2(sum(fl.filter((f) => f.amt > 0), (f) => f.amt)), withdrawals: r2(-sum(fl.filter((f) => f.amt < 0), (f) => f.amt)),
      net: s.net, trades: s.n, wins: s.wins, losses: s.losses, winRate: s.winRate, commission: s.commission, swap: s.swap, fees: s.fees,
      profitFactor: s.pf, maxDrawdown: dd.max, maxDrawdownAbs: dd.maxAbs, best: pick(s.n ? s.best : null), worst: pick(s.n ? s.worst : null), pairs,
    };
  }
  function reportCsv(r, label) {
    const q = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const rows = [['TEMPOFX report', label || ''], ['Period start', r.start], ['Period end', r.end], ['Starting balance', r.startBalance], ['Ending balance', r.endBalance],
      ['Deposits (not trading profit)', r.deposits], ['Withdrawals (not trading loss)', r.withdrawals], ['Net trading profit/loss', r.net], ['Trades', r.trades], ['Winning trades', r.wins],
      ['Losing trades', r.losses], ['Win rate %', r.winRate.toFixed(1)], ['Commission', r.commission], ['Swap', r.swap], ['Other fees', r.fees],
      ['Profit factor', r.profitFactor == null ? '' : r.profitFactor.toFixed(2)], ['Maximum drawdown %', r.maxDrawdown.toFixed(2)],
      ['Best trade', r.best ? `${r.best.symbol} ${r.best.side} ${r.best.net}` : ''], ['Worst trade', r.worst ? `${r.worst.symbol} ${r.worst.side} ${r.worst.net}` : ''], [],
      ['Instrument', 'Trades', 'Won', 'Lost', 'Win rate %', 'Net', 'Profit factor'], ...r.pairs.map((p) => [p.symbol, p.n, p.wins, p.losses, p.winRate.toFixed(1), p.net, p.pf == null ? '' : p.pf.toFixed(2)])];
    return rows.map((x) => x.map(q).join(',')).join('\n');
  }

  /* ---------- analytics page bundle ---------- */
  function analyze(trades, flows, opts = {}) {
    const tz = opts.tz || 'UTC', ev = events(trades, flows);
    const s = summarize(trades);
    const daily = groupBy(trades, (t) => dayKey(t.close, tz)).sort((a, b) => (a.key < b.key ? -1 : 1));
    const monthly = groupBy(trades, (t) => monthKey(t.close, tz)).sort((a, b) => (a.key < b.key ? -1 : 1));
    const pairs = groupBy(trades, (t) => t.sym).sort((a, b) => b.net - a.net);
    const sessions = SESSIONS.map(([id, name, , , hours]) => { const list = trades.filter((t) => sessionOf(t.open)[0] === id); return { id, name, hours, ...summarize(list) }; });
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => ({ key: d, ...summarize(trades.filter((t) => (parts(t.open, tz).wd + 6) % 7 === i)) }));
    const perDay = daily.map((d) => d.n), activeDays = perDay.length;
    const span = trades.length ? Math.max(1, (T(trades[trades.length - 1].close) - T(trades[0].open)) / 864e5) : 0;
    const hours = Array.from({ length: 24 }, (_, h) => trades.filter((t) => parts(t.open, tz).h === h).length);
    return {
      summary: s, dd: drawdown(ev), daily, monthly, pairs, sessions, weekdays, hours,
      frequency: { activeDays, perActiveDay: activeDays ? s.n / activeDays : 0, perWeek: span ? (s.n / span) * 7 : 0, busiest: daily.reduce((m, d) => (d.n > (m ? m.n : 0) ? d : m), null) },
      costsShare: s.grossProfit > 0 ? (-s.costs / s.grossProfit) * 100 : null,
    };
  }

  /* ---------- insights: plain-language observations about past trades ---------- */
  function insights(trades, flows, opts = {}) {
    const out = [], money = opts.money || ((v) => (v < 0 ? '−' : '') + '$' + Math.abs(v).toFixed(2));
    const risk = opts.riskPct || 0.5, maxDD = opts.maxDD || 8, tz = opts.tz || 'UTC', positions = opts.positions || [];
    const add = (level, id, title, text, review) => out.push({ level, id, title, text, review });
    const n = trades.length;
    if (n < 5) {
      add('info', 'sample', 'Not enough closed trades yet', `Insights need at least 5 closed trades; there ${n === 1 ? 'is' : 'are'} ${n} so far. They become more reliable after about 30.`, 'Keep trading your plan on demo and check back.');
      if (!positions.some((p) => !(+p.sl > 0))) return out;
    }
    const pct = (v) => v.toFixed(0) + '%';
    if (n >= 5) {
      const pairs = groupBy(trades, (t) => t.sym).filter((g) => g.n >= 5).sort((a, b) => b.net - a.net);
      if (pairs.length && pairs[0].net > 0) add('good', 'pair-best', `${pairs[0].key} has been your strongest pair`, `${money(pairs[0].net)} over ${pairs[0].n} trades, winning ${pct(pairs[0].winRate)} of them${pairs[0].pf ? `, profit factor ${pairs[0].pf.toFixed(2)}` : ''}.`, 'Past results only. Keep following your rules on this pair; do not raise risk because of it.');
      for (const g of pairs.filter((x) => x.net < 0).slice(-2)) add('warn', 'pair-weak-' + g.key, `${g.key} has lost money`, `${money(g.net)} over ${g.n} trades, winning ${pct(g.winRate)}.`, `Review your ${g.key} trades in Trade history before taking more.`);
      const sess = SESSIONS.map(([id, name, , , hrs]) => ({ id, name, hrs, ...summarize(trades.filter((t) => sessionOf(t.open)[0] === id)) })).filter((x) => x.n >= 5);
      for (const x of sess.filter((x) => x.net < 0)) add('warn', 'sess-' + x.id, `Weak results in the ${x.name.toLowerCase()}`, `Trades opened ${x.hrs} lost ${money(x.net)} over ${x.n} trades (win rate ${pct(x.winRate)}).`, 'Check whether these setups really met your H1 → M15 → M5 rules, or whether spread and volatility were different then.');
      const best = sess.filter((x) => x.net > 0).sort((a, b) => b.net - a.net)[0];
      if (best && sess.length > 1) add('good', 'sess-best', `Best results in the ${best.name.toLowerCase()}`, `${money(best.net)} over ${best.n} trades opened ${best.hrs}.`, 'Your trading session settings in Risk management control when the bot may trade.');
      const s = summarize(trades);
      if (s.lossStreak >= 4) add('warn', 'streak', `Losing streak of ${s.lossStreak} trades`, `Your longest run of losses in a row is ${s.lossStreak}. At 0.5% risk that is about ${(s.lossStreak * risk).toFixed(1)}% of the account.`, 'Streaks happen in any strategy. The daily loss limit exists to stop a streak growing.');
      if (n >= 20) {
        let afterLoss = 0, afterLossLost = 0;
        for (let i = 1; i < n; i++) if (trades[i - 1].net <= 0) { afterLoss++; if (trades[i].net <= 0) afterLossLost++; }
        const base = (s.losses / n) * 100, cond = afterLoss ? (afterLossLost / afterLoss) * 100 : 0;
        if (afterLoss >= 8 && cond - base >= 15) add('warn', 'after-loss', 'Trades right after a loss do worse', `After a losing trade, the next trade also lost ${pct(cond)} of the time, compared with ${pct(base)} overall.`, 'This can be a sign of trading to win money back. Consider a short pause after a loss.');
      }
      let quick = 0, quickNet = 0;
      for (let i = 1; i < n; i++) if (trades[i - 1].net < 0 && T(trades[i].open) - T(trades[i - 1].close) < 15 * 60000 && T(trades[i].open) >= T(trades[i - 1].close)) { quick++; quickNet += trades[i].net; }
      if (quick >= 3 && quickNet < 0) add('warn', 'quick-reentry', 'Quick re-entries after losses', `${quick} trades were opened within 15 minutes of a losing trade closing. Together they made ${money(quickNet)}.`, 'Wait for a fresh, closed-candle setup on all three timeframes before re-entering.');
      const days = groupBy(trades, (t) => dayKey(t.open, tz)), counts = days.map((d) => d.n).sort((a, b) => a - b), median = counts[Math.floor(counts.length / 2)] || 0;
      const busy = days.filter((d) => d.n >= Math.max(5, median * 2));
      if (busy.length) { const bn = sum(busy, (d) => d.net); add(bn < 0 ? 'warn' : 'info', 'frequency', 'Very busy trading days', `On ${busy.length} day${busy.length > 1 ? 's' : ''} you took ${Math.max(5, median * 2)} or more trades (a normal day is ${median}). Those days made ${money(bn)} in total.`, 'Your strategy waits for H1, M15 and M5 to agree, which should not happen many times a day.'); }
      if (s.noSl) { const ns = trades.filter((t) => !(t.sl > 0)), nsNet = sum(ns, (t) => t.net); add('warn', 'no-sl', `${s.noSl} closed trade${s.noSl > 1 ? 's' : ''} had no stop loss`, `Trades without a stop loss made ${money(nsNet)} in total. Your rules require a stop loss on every trade.`, 'Always set the stop loss when opening the trade.'); }
      const ev = events(trades, flows), over = [];
      for (const t of trades.filter((x) => x.net < 0)) { const b = balanceAt(ev, T(t.open) - 1); if (b > 0) { const p = (-t.net / b) * 100; if (p > risk * 1.1) over.push({ t, p }); } }
      if (over.length) { const worst = over.sort((a, b) => b.p - a.p)[0]; add('warn', 'risk', `${over.length} loss${over.length > 1 ? 'es were' : ' was'} bigger than your ${risk}% limit`, `The largest lost ${worst.p.toFixed(2)}% of the balance (${worst.t.sym}, ${money(worst.t.net)}). Small overruns can come from spread and slippage; large ones usually mean the lot size was too big.`, 'Use the position size calculator in Risk management before each trade.'); }
      else { const losers = trades.filter((x) => x.net < 0).length; if (losers >= 5) add('good', 'risk-ok', `Losses stayed within your ${risk}% limit`, `All ${losers} losing trades lost no more than about ${risk}% of the balance at the time.`, 'Keep sizing every trade with the calculator.'); }
      const nowT = opts.now ? T(opts.now) : Date.now(), ddNow = drawdown(ev).current, ddThen = drawdown(ev.filter((e) => e.t <= nowT - 30 * 864e5)).current;
      if (ev.some((e) => e.t <= nowT - 30 * 864e5)) {
        const diff = ddNow - ddThen;
        if (ddNow >= maxDD * 0.75) add('warn', 'dd-high', 'Drawdown is close to your limit', `The account is ${ddNow.toFixed(1)}% below its peak; your limit is ${maxDD}%.`, 'Trade smaller or pause until results recover. Do not increase risk to recover faster.');
        else if (Math.abs(diff) >= 1) add(diff > 0 ? 'warn' : 'good', 'dd-change', diff > 0 ? 'Drawdown has grown this month' : 'Drawdown has improved this month', `The account is ${ddNow.toFixed(1)}% below its peak now, compared with ${ddThen.toFixed(1)}% 30 days ago.`, diff > 0 ? 'Review recent losing trades for a common cause.' : 'Keep following the same rules.');
      }
      if (n >= 20) {
        const w = Math.min(20, Math.floor(n / 2)), last = summarize(trades.slice(-w)), prev = summarize(trades.slice(-2 * w, -w));
        const better = last.expectancy > prev.expectancy;
        add(better ? 'good' : 'warn', 'trend', better ? 'Recent trades are doing better' : 'Recent trades are doing worse', `Your last ${w} trades won ${pct(last.winRate)} with an average result of ${money(last.expectancy)} per trade. The ${w} before that won ${pct(prev.winRate)}, averaging ${money(prev.expectancy)}.`, better ? 'Good — this describes the past only and does not predict the next trades.' : 'Compare recent trades with your written rules. Any change to the strategy must be tested on demo first.');
      }
    }
    const openNoSl = positions.filter((p) => !(+p.sl > 0));
    if (openNoSl.length) add('warn', 'open-no-sl', `${openNoSl.length} open position${openNoSl.length > 1 ? 's have' : ' has'} no stop loss`, openNoSl.map((p) => `${p.side} ${(+p.volume).toFixed(2)} ${p.symbol}`).join(', ') + ' is open without a stop loss.', 'Add a stop loss in MT5 now.');
    const order = { warn: 0, good: 1, info: 2 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  }

  return { summarize, groupBy, events, balanceAt, drawdown, balanceCurve, report, reportCsv, analyze, insights, periodBounds, lastCompleted, dayKey, monthKey, tzOffset, zonedMidnight, validTz, SESSIONS, sessionOf, parts };
});
