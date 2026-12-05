'use strict';
// MT5 bridge helpers: checks what the Expert Advisor sends, and turns MT5 deals into closed trades.
// Pure functions only (no database), so they can be tested on their own.

const DEAL_BUY = 0, DEAL_SELL = 1;
const ENTRY_IN = 0, ENTRY_OUT = 1, ENTRY_INOUT = 2, ENTRY_OUT_BY = 3;
const REASON = { 3: 'EA', 4: 'SL', 5: 'TP', 6: 'Stop out' };
const FUNDING_TYPES = new Set([2, 3, 6]); // balance, credit, bonus

class PayloadError extends Error {}
const fail = (m) => { throw new PayloadError(m); };

const num = (v, name, { min = -1e13, max = 1e13, allowNull = false } = {}) => {
  if ((v === null || v === undefined || v === '') && allowNull) return null;
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !isFinite(n) || n < min || n > max) fail(`Invalid ${name}.`);
  return n;
};
const int = (v, name, opts) => { const n = num(v, name, opts); if (n !== null && !Number.isInteger(n)) fail(`Invalid ${name}.`); return n; };
const ticket = (v, name) => { const s = String(v ?? '').trim(); if (!/^\d{1,19}$/.test(s)) fail(`Invalid ${name}.`); return s; };
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

// MT5 times are in the broker's server time zone; gmt_offset (seconds) converts them to real UTC.
function toUtc(serverSeconds, offset, msc) {
  const ms = msc && msc > 0 ? msc - offset * 1000 : (serverSeconds - offset) * 1000;
  return new Date(ms).toISOString();
}

function parsePayload(b) {
  if (!b || typeof b !== 'object') fail('Empty sync.');
  const offset = int(b.gmt_offset ?? 0, 'time zone', { min: -14 * 3600, max: 14 * 3600 });
  const p = {
    version: str(b.version, 20),
    login: ticket(b.login, 'account number'),
    server: str(b.server, 80),
    company: str(b.company, 120),
    currency: str(b.currency, 10).toUpperCase(),
    trade_mode: b.trade_mode === 'real' ? 'real' : 'demo',
    leverage: int(b.leverage ?? 0, 'leverage', { min: 0, max: 100000 }),
    balance: num(b.balance, 'balance'),
    equity: num(b.equity, 'equity'),
    margin: num(b.margin ?? 0, 'margin'),
    margin_free: num(b.margin_free ?? 0, 'free margin'),
    margin_level: num(b.margin_level ?? 0, 'margin level', { allowNull: true }),
    offset,
    more: b.more === true,
  };
  if (!p.server) fail('Missing server name.');
  if (!/^[A-Z]{2,6}$/.test(p.currency)) fail('Invalid account currency.');
  const positions = Array.isArray(b.positions) ? b.positions : [];
  const deals = Array.isArray(b.deals) ? b.deals : [];
  if (positions.length > 500) fail('Too many open positions in one sync.');
  if (deals.length > 1000) fail('Too many deals in one sync.');
  p.positions = positions.map((x) => ({
    ticket: ticket(x.ticket, 'position ticket'),
    symbol: str(x.symbol, 40) || fail('Position without a symbol.'),
    side: x.side === 'SELL' ? 'SELL' : x.side === 'BUY' ? 'BUY' : fail('Invalid position side.'),
    volume: num(x.volume, 'position volume', { min: 0 }),
    price_open: num(x.price_open, 'open price', { min: 0 }),
    sl: num(x.sl, 'stop loss', { min: 0, allowNull: true }) || null,
    tp: num(x.tp, 'take profit', { min: 0, allowNull: true }) || null,
    price_current: num(x.price_current, 'current price', { min: 0, allowNull: true }),
    swap: num(x.swap ?? 0, 'swap'),
    profit: num(x.profit ?? 0, 'profit'),
    opened_at: toUtc(int(x.time, 'open time', { min: 0, max: 4e9 }), offset, 0),
    magic: ticket(x.magic ?? 0, 'magic'),
    comment: str(x.comment, 64),
  }));
  // Pending orders (Bridge 1.1+). Older Bridges do not send the field: null means "not reported", never "none".
  const ORDER_TYPES = ['BUY LIMIT', 'SELL LIMIT', 'BUY STOP', 'SELL STOP', 'BUY STOP LIMIT', 'SELL STOP LIMIT'];
  if (b.orders !== undefined && !Array.isArray(b.orders)) fail('Invalid pending orders.');
  if (Array.isArray(b.orders) && b.orders.length > 200) fail('Too many pending orders in one sync.');
  p.orders = Array.isArray(b.orders) ? b.orders.map((x) => {
    const exp = int(x.expires ?? 0, 'order expiry', { min: 0, max: 4e9 });
    return {
      ticket: ticket(x.ticket, 'order ticket'),
      symbol: str(x.symbol, 40) || fail('Order without a symbol.'),
      type: ORDER_TYPES.includes(x.type) ? x.type : fail('Invalid order type.'),
      volume: num(x.volume, 'order volume', { min: 0 }),
      price_open: num(x.price_open, 'order price', { min: 0 }),
      sl: num(x.sl, 'order stop loss', { min: 0, allowNull: true }) || null,
      tp: num(x.tp, 'order take profit', { min: 0, allowNull: true }) || null,
      price_current: num(x.price_current, 'current price', { min: 0, allowNull: true }),
      placed_at: toUtc(int(x.time, 'order time', { min: 0, max: 4e9 }), offset, 0),
      expires_at: exp > 0 ? toUtc(exp, offset, 0) : null,
      magic: ticket(x.magic ?? 0, 'magic'),
      comment: str(x.comment, 64),
    };
  }) : null;
  let lastTime = 0;
  p.deals = deals.map((x) => {
    const t = int(x.time, 'deal time', { min: 0, max: 4e9 });
    lastTime = Math.max(lastTime, t);
    return {
      ticket: ticket(x.ticket, 'deal ticket'),
      position_id: ticket(x.position ?? 0, 'position id'),
      order_id: ticket(x.order ?? 0, 'order id'),
      deal_time: toUtc(t, offset, int(x.time_msc ?? 0, 'deal time', { min: 0, max: 4e12 })),
      deal_type: int(x.type, 'deal type', { min: 0, max: 30 }),
      entry: int(x.entry ?? 0, 'deal entry', { min: 0, max: 3 }),
      reason: int(x.reason ?? 0, 'deal reason', { min: 0, max: 30 }),
      symbol: str(x.symbol, 40),
      volume: num(x.volume ?? 0, 'deal volume', { min: 0 }),
      price: num(x.price ?? 0, 'deal price', { min: 0 }),
      sl: num(x.sl, 'deal stop loss', { min: 0, allowNull: true }) || null,
      tp: num(x.tp, 'deal take profit', { min: 0, allowNull: true }) || null,
      commission: num(x.commission ?? 0, 'commission'),
      swap: num(x.swap ?? 0, 'swap'),
      fee: num(x.fee ?? 0, 'fee'),
      profit: num(x.profit ?? 0, 'profit'),
      magic: ticket(x.magic ?? 0, 'magic'),
      comment: str(x.comment, 64),
    };
  });
  p.lastDealTime = lastTime; // broker server time, used as the history cursor
  return p;
}

const r2 = (n) => Math.round(n * 100) / 100;
const vwap = (list) => { const v = list.reduce((s, d) => s + d.volume, 0); return v ? list.reduce((s, d) => s + d.price * d.volume, 0) / v : 0; };

// Groups MT5 deals into finished trades with real commission, swap, fees and net result.
// A trade counts as closed only when everything that was opened has been closed.
function buildTrades(deals, accountLabel) {
  const rows = deals.map((d) => ({ ...d, volume: +d.volume || 0, price: +d.price || 0, commission: +d.commission || 0, swap: +d.swap || 0, fee: +d.fee || 0, profit: +d.profit || 0, sl: d.sl == null ? null : +d.sl, tp: d.tp == null ? null : +d.tp, time: new Date(d.deal_time) }));
  const flows = rows.filter((d) => FUNDING_TYPES.has(d.deal_type) && d.profit !== 0).map((d) => ({
    id: String(d.ticket), type: d.profit > 0 ? 'Deposit' : 'Withdrawal', amt: r2(d.profit), t: d.time,
    ref: 'MT5 deal #' + d.ticket, method: d.comment || (d.deal_type === 2 ? 'Balance operation' : d.deal_type === 3 ? 'Credit' : 'Bonus'), verified: true,
  })).sort((a, b) => a.t - b.t);
  const byPos = new Map();
  for (const d of rows) {
    if (d.deal_type !== DEAL_BUY && d.deal_type !== DEAL_SELL) continue;
    const k = String(d.position_id);
    if (!byPos.has(k)) byPos.set(k, []);
    byPos.get(k).push(d);
  }
  const trades = [];
  for (const [pid, list] of byPos) {
    list.sort((a, b) => a.time - b.time);
    const ins = list.filter((d) => d.entry === ENTRY_IN || d.entry === ENTRY_INOUT);
    const outs = list.filter((d) => d.entry === ENTRY_OUT || d.entry === ENTRY_OUT_BY || d.entry === ENTRY_INOUT);
    if (!ins.length || !outs.length) continue;
    const vin = ins.reduce((s, d) => s + d.volume, 0), vout = outs.reduce((s, d) => s + d.volume, 0);
    if (vout + 1e-6 < vin) continue; // partly closed: still an open position
    const first = ins[0], last = outs[outs.length - 1];
    const side = first.deal_type === DEAL_BUY ? 'BUY' : 'SELL', dir = side === 'BUY' ? 1 : -1;
    const entry = vwap(ins), exit = vwap(outs);
    const commission = r2(list.reduce((s, d) => s + d.commission, 0));
    const swap = r2(list.reduce((s, d) => s + d.swap, 0));
    const fees = r2(list.reduce((s, d) => s + d.fee, 0));
    const gross = r2(list.reduce((s, d) => s + d.profit, 0));
    const sl = last.sl || first.sl || null, tp = last.tp || first.tp || null;
    const magic = String(first.magic || '0');
    trades.push({
      id: pid, acct: accountLabel, sym: first.symbol, side, entry, exit, lot: r2(vin), sl, tp,
      open: first.time, close: last.time, gross, comm: commission, swap, fees, net: r2(gross + commission + swap + fees),
      strat: magic === '0' ? 'Manual' : magic === '20261204' ? 'TEMPOFX bot' : 'Expert Advisor #' + magic, magic,
      res: REASON[last.reason] || 'Manual', pips: (exit - entry) * dir, slp: sl ? Math.abs(entry - sl) : null, real: true,
    });
  }
  trades.sort((a, b) => a.close - b.close);
  return { trades, flows };
}

module.exports = { parsePayload, buildTrades, PayloadError, toUtc };
