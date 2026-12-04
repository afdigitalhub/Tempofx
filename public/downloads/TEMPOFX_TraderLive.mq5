//+------------------------------------------------------------------+
//|                                         TEMPOFX_TraderLive.mq5   |
//|   TEMPOFX Trader Live - REAL-ACCOUNT execution for the TEMPOFX bot|
//|                                     https://tempofx.onrender.com  |
//+------------------------------------------------------------------+
//
// What it does:
//  - Every few seconds: asks TEMPOFX for the bot state and any emergency stop,
//    and sends the current bid/ask and forming candles for the live chart.
//  - On every new M5 candle: sends the last closed H1, M15 and M5 candles,
//    account equity and symbol details. TEMPOFX applies the strategy and risk
//    limits, records the decision, and may answer with ONE live order.
//  - Places that order with its stop loss and take profit, then reports the result.
//  - Uploads past M5 candles when you ask for a backtest.
//  New in 1.2 (used when the approved strategy is MTF v2):
//  - Break-even: moves the stop loss to the entry price at the approved +1R.
//  - Friday: no new trades in the last 2 hours of the broker's Friday session,
//    and closes the bot's positions 30 minutes before the broker's Friday close.
//  - Sends the broker's swap rates and trading hours.
//  - Uploads MT5's economic calendar (founder account) for news and the news filter.
//  - Restart and disconnection recovery: reports are queued and retried, and after
//    a restart it sends its own positions and recent deals so TEMPOFX can match them.
//
// Safety:
//  - Runs ONLY on REAL accounts, and only after the member authorised live trading
//    for this exact account in TEMPOFX (typed START LIVE + account number).
//    For demo accounts use TEMPOFX Trader 1.2. Uses a LIVE trading key (tfxl_...).
//  - Real money: losses are real. A stop loss limits risk but does not guarantee
//    the maximum loss (gaps, slippage).
//  - Never sees or sends your MT5 password. Uses a trading key from TEMPOFX.
//  - Emergency stop in TEMPOFX closes the positions this Trader opened.
//  - Only touches positions with its own magic number (20261204).
//  - Never places the same TEMPOFX order twice: every order carries its TEMPOFX
//    number (#id) in the comment, and after a restart the Trader checks MT5
//    positions and history for it before doing anything.
//  - Re-checks the 0.5% risk at the moment of sending and lowers the lot if needed.
//
// MT5 setting: Tools -> Options -> Expert Advisors -> tick "Allow WebRequest
// for listed URL" and add https://tempofx.onrender.com . Algo Trading must be ON
// for live orders to be placed.
//
#property copyright   "TEMPOFX"
#property link        "https://tempofx.onrender.com"
#property version     "1.20"
#property description "TEMPOFX Trader Live (REAL ACCOUNTS, REAL MONEY)"
#property description "Executes the TEMPOFX bot's live orders with stop loss and take profit."
#property description "Runs only on real accounts you authorised in TEMPOFX. Never sends your password."

#include <Trade/Trade.mqh>

input string InpTradeKey    = "";                             // TEMPOFX LIVE trading key (tfxl_...)
input string InpServerUrl   = "https://tempofx.onrender.com"; // TEMPOFX address
input int    InpPollSeconds = 15;                             // Check TEMPOFX every (seconds, min 5)

#define TRADER_VERSION "1.2"
#define TRADER_BUILD   "1.2.1-live"   // exact build, shown in MT5 and in TEMPOFX preflight checks
#define BOT_MAGIC      20261204
#define BARS_SENT      150
#define HIST_CHUNK     1500
#define TIMEOUT_MS     60000

CTrade   trade;
string   g_url = "", g_key = "", g_status = "Starting...", g_reason = "", g_state = "unknown", g_lastOrderId = "", g_pendReport = "";
bool     g_ready = false, g_busy = false, g_histActive = false;
datetime g_lastBar = 0;
MqlRates g_hist[];
int      g_histSent = 0, g_histTotal = 0;
// 1.2: management settings from TEMPOFX, queued reports, calendar upload
bool     g_mgOn = false, g_weekendClose = true, g_closeNow = false, g_reconciled = false;
double   g_beR = 0;
int      g_fridayCloseMin = 30, g_cutoffMin = 120;
string   g_qPath[], g_qBody[];
string   g_calCur[];
int      g_calIdx = -1;
datetime g_calFrom = 0, g_calTo = 0;
bool     g_calHistory = false;

//+------------------------------------------------------------------+
int OnInit()
  {
   g_url = InpServerUrl;
   StringTrimLeft(g_url);
   StringTrimRight(g_url);
   while(StringLen(g_url) > 0 && StringSubstr(g_url, StringLen(g_url) - 1, 1) == "/")
      g_url = StringSubstr(g_url, 0, StringLen(g_url) - 1);
   g_key = InpTradeKey;
   StringTrimLeft(g_key);
   StringTrimRight(g_key);
   if(StringLen(g_key) < 25 || StringSubstr(g_key, 0, 5) != "tfxl_")
     {
      g_status = "No LIVE trading key yet. In TEMPOFX select your live account, open Bot settings, tap 'Create live key', copy it, and paste it into this EA's Inputs.";
      ShowStatus();
      return(INIT_SUCCEEDED);
     }
   if(AccountInfoInteger(ACCOUNT_TRADE_MODE) != ACCOUNT_TRADE_MODE_REAL)
     {
      g_status = "TEMPOFX Trader Live only runs on REAL accounts. For a demo account use TEMPOFX Trader 1.2. Nothing will be traded.";
      ShowStatus();
      Print("TEMPOFX Trader: ", g_status);
      return(INIT_SUCCEEDED);
     }
   trade.SetExpertMagicNumber(BOT_MAGIC);
   trade.SetDeviationInPoints(10);
   trade.SetTypeFillingBySymbol(_Symbol);
   g_ready = true;
   g_status = "Connecting to TEMPOFX...";
   ShowStatus();
   int secs = InpPollSeconds;
   if(secs < 5)
      secs = 5;
   EventSetTimer(secs);
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   ArrayFree(g_hist);
   Comment("");
  }

void OnTick()
  {
   // Polling is done on the timer. Break-even is also checked on every price change, like the backtest's candle high/low.
   if(g_ready && !g_busy && g_mgOn)
      ManagePositions();
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   if(!g_ready || g_busy)
      return;
   g_busy = true;
   if(AccountInfoInteger(ACCOUNT_TRADE_MODE) != ACCOUNT_TRADE_MODE_REAL)
     {
      g_status = "This terminal is no longer on a real account. TEMPOFX Trader Live stopped.";
      g_ready = false;
      ShowStatus();
      g_busy = false;
      return;
     }
   if(g_pendReport != "")
     {
      string r0 = "";
      if(Post("/api/engine/result", g_pendReport, r0) == 200)
         g_pendReport = "";
     }
   FlushQueue();
   if(!g_reconciled)
      Reconcile();
   Poll();
   ManagePositions();
   if(g_calIdx >= 0 && ArraySize(g_qPath) < 10)
      CalendarStep(); // one currency at a time, only when earlier uploads have gone out
   datetime bar = iTime(_Symbol, PERIOD_M5, 0);
   if(bar != 0 && bar != g_lastBar)
     {
      g_lastBar = bar;
      Tick();
     }
   if(g_histActive)
      UploadHistoryStep();
   ShowStatus();
   g_busy = false;
  }

//+------------------------------------------------------------------+
//| Poll: bot state, emergency stop, history request, live quotes    |
//+------------------------------------------------------------------+
void Poll()
  {
   string j = "{" + Base();
   j += "," + N("bid", SymbolInfoDouble(_Symbol, SYMBOL_BID), Digs());
   j += "," + N("ask", SymbolInfoDouble(_Symbol, SYMBOL_ASK), Digs());
   j += ",\"forming\":{\"m5\":" + BarsJson(PERIOD_M5, 0, 1) + ",\"m15\":" + BarsJson(PERIOD_M15, 0, 1) + ",\"h1\":" + BarsJson(PERIOD_H1, 0, 1) + "}";
   j += "," + Q("status", g_status) + "}";
   string resp = "";
   int code = Post("/api/engine/poll", j, resp);
   if(code != 200)
     {
      HandleError(code, resp);
      return;
     }
   g_state = JsonString(resp, "state");
   string cmd = JsonString(resp, "command");
   if(cmd == "close_all")
      CloseAll();
   g_mgOn = JsonBool(resp, "enabled");
   g_beR = JsonDouble(resp, "be_r");
   g_weekendClose = g_mgOn && JsonBool(resp, "weekend_close");
   g_closeNow = g_mgOn && JsonBool(resp, "close_now");
   if(JsonDouble(resp, "friday_close_min") > 0)
      g_fridayCloseMin = (int)JsonDouble(resp, "friday_close_min");
   if(JsonDouble(resp, "entry_cutoff_min") > 0)
      g_cutoffMin = (int)JsonDouble(resp, "entry_cutoff_min");
   string cc = JsonString(resp, "currencies");
   if(cc != "" && g_calIdx < 0)
     {
      long off = (long)(TimeTradeServer() - TimeGMT());
      g_calFrom = (datetime)((long)JsonDouble(resp, "from") + off);
      g_calTo = (datetime)((long)JsonDouble(resp, "to") + off);
      g_calHistory = JsonBool(resp, "history");
      if(StringSplit(cc, ',', g_calCur) > 0)
         g_calIdx = 0;
     }
   long months = (long)JsonDouble(resp, "history_months");
   if(months > 0 && !g_histActive)
      StartHistory((int)months);
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED))
      g_status = "Connected, but Algo Trading is OFF: live orders cannot be placed. Turn on Algo Trading in MT5.";
   else
      if(StringFind(g_status, "Connected") != 0)
         g_status = "Connected";
  }

//+------------------------------------------------------------------+
//| New M5 candle: send closed candles, receive the decision         |
//+------------------------------------------------------------------+
void Tick()
  {
   string j = "{" + Base();
   j += "," + Q("version", TRADER_VERSION);
   j += "," + Q("build", TRADER_BUILD);
   j += "," + Q("trade_mode", AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_DEMO ? "demo" : "real");
   j += "," + N("equity", AccountInfoDouble(ACCOUNT_EQUITY), 2);
   j += "," + N("balance", AccountInfoDouble(ACCOUNT_BALANCE), 2);
   j += "," + N("bid", SymbolInfoDouble(_Symbol, SYMBOL_BID), Digs());
   j += "," + N("ask", SymbolInfoDouble(_Symbol, SYMBOL_ASK), Digs());
   j += "," + Q("status", g_status);
   j += ",\"spec\":" + SpecJson();
   j += ",\"positions\":" + PositionsJson();
   j += ",\"bars\":{\"h1\":" + BarsJson(PERIOD_H1, 1, BARS_SENT) + ",\"m15\":" + BarsJson(PERIOD_M15, 1, BARS_SENT) + ",\"m5\":" + BarsJson(PERIOD_M5, 1, BARS_SENT) + "}}";
   string resp = "";
   int code = Post("/api/engine/tick", j, resp);
   if(code != 200)
     {
      HandleError(code, resp);
      return;
     }
   g_state = JsonString(resp, "state");
   g_reason = JsonString(resp, "reason");
   if(JsonString(resp, "action") == "open")
      Execute(resp);
  }

//+------------------------------------------------------------------+
//| Place one live order exactly as TEMPOFX decided                  |
//+------------------------------------------------------------------+
void Execute(const string resp)
  {
   string id = JsonString(resp, "id");
   if(id == "" || id == g_lastOrderId)
      return;
   string side = JsonString(resp, "side");
   double volume = JsonDouble(resp, "volume");
   double sl = JsonDouble(resp, "sl");
   double tp = JsonDouble(resp, "tp");
   double riskMax = JsonDouble(resp, "risk_max");
   long maxSpread = (long)JsonDouble(resp, "max_spread_points");
   string comment = JsonString(resp, "comment");
   g_lastOrderId = id;
   // 1. Already placed before a restart? Report what MT5 actually has; never place it twice.
   ulong fTicket = 0;
   double fPrice = 0;
   if(FindOrderInMT5(id, fTicket, fPrice))
     { Report(id, true, (long)fTicket, fPrice, "Already in MT5 (found after restart) - not placed again"); return; }
   string gv = "TFXL_" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + "_last";
   if(GlobalVariableCheck(gv) && StringToDouble(id) <= GlobalVariableGet(gv))
     { Report(id, false, 0, 0, "Not placed again: this order was already tried before MT5 restarted and is not in MT5 history"); return; }
   // 2. Safety checks inside MT5.
   if(AccountInfoInteger(ACCOUNT_TRADE_MODE) != ACCOUNT_TRADE_MODE_REAL)
     { Report(id, false, 0, 0, "Refused: TEMPOFX Trader Live only trades real accounts"); return; }
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED))
     { Report(id, false, 0, 0, "Algo Trading is off in MT5"); return; }
   long spread = SymbolInfoInteger(_Symbol, SYMBOL_SPREAD);
   if(maxSpread > 0 && spread > maxSpread)
     { Report(id, false, 0, 0, "Spread " + IntegerToString(spread) + " points is above the limit of " + IntegerToString(maxSpread)); return; }
   if(HasBotPosition())
     { Report(id, false, 0, 0, "A TEMPOFX position is already open on " + _Symbol); return; }
   if(g_mgOn && MinutesToFridayClose() >= 0 && MinutesToFridayClose() < g_cutoffMin)
     { Report(id, false, 0, 0, "Friday cut-off: the broker closes for the weekend in " + IntegerToString(MinutesToFridayClose()) + " minutes"); return; }
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID), ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   if(side == "BUY" && !(sl < bid && tp > ask))
     { Report(id, false, 0, 0, "Price moved past the stop loss or take profit before sending - skipped"); return; }
   if(side == "SELL" && !(sl > ask && tp < bid))
     { Report(id, false, 0, 0, "Price moved past the stop loss or take profit before sending - skipped"); return; }
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double vmin = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double vmax = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   if(step <= 0)
      step = 0.01;
   double vol = MathFloor(volume / step + 1e-9) * step;
   // 3. Re-check the risk at today's price: never more than the 0.5% planned by TEMPOFX.
   double loss1 = LossPerLot(side, side == "BUY" ? ask : bid, sl);
   if(riskMax > 0 && loss1 > 0)
     {
      double cap = MathFloor(riskMax / loss1 / step + 1e-9) * step;
      if(vol > cap)
         vol = cap;
     }
   if(vol > vmax)
      vol = vmax;
   if(vol < vmin || sl <= 0 || tp <= 0)
     { Report(id, false, 0, 0, "Skipped: even the smallest lot would risk more than the limit, or order details are out of range"); return; }
   int dg = Digs();
   vol = NormalizeDouble(vol, 2);
   sl = NormalizeDouble(sl, dg);
   tp = NormalizeDouble(tp, dg);
   GlobalVariableSet(gv, StringToDouble(id));   // remembered across restarts before anything is sent
   bool sent = false;
   if(side == "BUY")
      sent = trade.Buy(vol, _Symbol, 0.0, sl, tp, comment);
   else
      if(side == "SELL")
         sent = trade.Sell(vol, _Symbol, 0.0, sl, tp, comment);
   uint rc = trade.ResultRetcode();
   bool ok = sent && (rc == TRADE_RETCODE_DONE || rc == TRADE_RETCODE_PLACED || rc == TRADE_RETCODE_DONE_PARTIAL);
   string msg = trade.ResultRetcodeDescription() + " (" + IntegerToString((long)rc) + ")";
   if(ok && vol < NormalizeDouble(volume, 2))
      msg += " - lot lowered from " + DoubleToString(volume, 2) + " to " + DoubleToString(vol, 2) + " to stay within the risk limit";
   ulong ticket = ok ? (trade.ResultDeal() > 0 && HistoryDealSelect(trade.ResultDeal()) ? (ulong)HistoryDealGetInteger(trade.ResultDeal(), DEAL_POSITION_ID) : trade.ResultOrder()) : 0;
   Report(id, ok, (long)ticket, trade.ResultPrice(), msg);
   g_status = ok ? "Connected. LIVE order filled: " + side + " " + DoubleToString(vol, 2) + " " + _Symbol : "Connected. LIVE order failed: " + msg;
   Print("TEMPOFX Trader: ", g_status);
  }

// Money lost on 1 lot if price goes from `price` to the stop loss (broker's own calculation).
double LossPerLot(const string side, const double price, const double sl)
  {
   double pr = 0;
   if(!OrderCalcProfit(side == "BUY" ? ORDER_TYPE_BUY : ORDER_TYPE_SELL, _Symbol, 1.0, price, sl, pr))
      return(0);
   return(pr < 0 ? -pr : 0);
  }

// True when the comment carries exactly this TEMPOFX order number (#id).
bool HasTag(const string c, const string id)
  {
   int k = StringFind(c, "#" + id);
   if(k < 0)
      return(false);
   int e = k + 1 + StringLen(id);
   if(e >= StringLen(c))
      return(true);
   ushort ch = StringGetCharacter(c, e);
   return(ch < '0' || ch > '9');
  }

// Looks for a TEMPOFX order in open positions and in the last 3 days of MT5 history.
bool FindOrderInMT5(const string id, ulong &ticket, double &price)
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0 || PositionGetInteger(POSITION_MAGIC) != BOT_MAGIC)
         continue;
      if(HasTag(PositionGetString(POSITION_COMMENT), id))
        { ticket = t; price = PositionGetDouble(POSITION_PRICE_OPEN); return(true); }
     }
   if(!HistorySelect(TimeCurrent() - 3 * 86400, TimeCurrent() + 86400))
      return(false);
   for(int i = HistoryDealsTotal() - 1; i >= 0; i--)
     {
      ulong d = HistoryDealGetTicket(i);
      if(d == 0 || HistoryDealGetInteger(d, DEAL_MAGIC) != BOT_MAGIC || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_IN)
         continue;
      if(HasTag(HistoryDealGetString(d, DEAL_COMMENT), id))
        { ticket = (ulong)HistoryDealGetInteger(d, DEAL_POSITION_ID); price = HistoryDealGetDouble(d, DEAL_PRICE); return(true); }
     }
   return(false);
  }

void Report(const string id, const bool ok, const long ticket, const double price, const string msg)
  {
   string j = "{" + Base() + "," + Q("id", id) + ",\"ok\":" + (ok ? "true" : "false") + "," + Q("ticket", IntegerToString(ticket)) + "," + N("price", price, Digs()) + "," + Q("message", msg) + "}";
   string resp = "";
   if(Post("/api/engine/result", j, resp) != 200)
      g_pendReport = j;   // retried on the next timer until TEMPOFX has it
  }

bool HasBotPosition()
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0)
         continue;
      if(PositionGetInteger(POSITION_MAGIC) == BOT_MAGIC && PositionGetString(POSITION_SYMBOL) == _Symbol)
         return(true);
     }
   return(false);
  }

// Emergency stop: close only positions this Trader opened (magic 20261204).
void CloseAll()
  {
   int closed = 0, failed = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0)
         continue;
      if(PositionGetInteger(POSITION_MAGIC) != BOT_MAGIC)
         continue;
      if(trade.PositionClose(t))
         closed++;
      else
         failed++;
     }
   string j = "{" + Base() + ",\"closed\":" + IntegerToString(closed) + ",\"failed\":" + IntegerToString(failed) + "}";
   string resp = "";
   Post("/api/engine/command-done", j, resp);
   g_status = "EMERGENCY STOP: closed " + IntegerToString(closed) + " bot position(s)" + (failed > 0 ? ", " + IntegerToString(failed) + " failed - close them manually" : "");
   Print("TEMPOFX Trader: ", g_status);
  }

//+------------------------------------------------------------------+
//| Price history upload for backtests                               |
//+------------------------------------------------------------------+
void StartHistory(const int months)
  {
   int need = months * 31 * 288;
   ArrayFree(g_hist);
   int got = CopyRates(_Symbol, PERIOD_M5, 1, need, g_hist);
   if(got <= 0)
     {
      g_status = "Connected. MT5 is still loading price history; will retry.";
      return;
     }
   g_histTotal = got;
   g_histSent = 0;
   g_histActive = true;
   g_status = "Connected. Uploading " + IntegerToString(got) + " M5 candles for backtesting...";
  }

void UploadHistoryStep()
  {
   for(int k = 0; k < 3 && g_histActive; k++)
     {
      int count = (g_histTotal - g_histSent < HIST_CHUNK) ? g_histTotal - g_histSent : HIST_CHUNK;
      bool done = (g_histSent + count >= g_histTotal);
      string bars = "[";
      int dg = Digs();
      for(int i = g_histSent; i < g_histSent + count; i++)
        {
         if(i > g_histSent)
            bars += ",";
         bars += "[" + IntegerToString((long)g_hist[i].time) + "," + DoubleToString(g_hist[i].open, dg) + "," + DoubleToString(g_hist[i].high, dg) + "," +
                 DoubleToString(g_hist[i].low, dg) + "," + DoubleToString(g_hist[i].close, dg) + "," + IntegerToString(g_hist[i].spread) + "]";
        }
      bars += "]";
      string j = "{" + Base() + ",\"spec\":" + SpecJson() + ",\"bars\":" + bars + ",\"done\":" + (done ? "true" : "false") + "}";
      string resp = "";
      int code = Post("/api/engine/history", j, resp);
      if(code != 200)
        {
         HandleError(code, resp);
         return;
        }
      g_histSent += count;
      g_status = "Connected. Uploaded " + IntegerToString(g_histSent) + " of " + IntegerToString(g_histTotal) + " M5 candles.";
      if(done)
        {
         g_histActive = false;
         ArrayFree(g_hist);
         g_status = "Connected. Price history upload complete.";
        }
     }
  }

//+------------------------------------------------------------------+
//| JSON building                                                    |
//+------------------------------------------------------------------+
int Digs() { return((int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS)); }

string Base()
  {
   long off = (long)TimeTradeServer() - (long)TimeGMT();
   off = (long)MathRound(off / 900.0) * 900;
   return(Q("login", IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))) + "," + Q("server", AccountInfoString(ACCOUNT_SERVER)) + "," +
          Q("symbol", _Symbol) + "," + I("gmt_offset", off));
  }

string SpecJson()
  {
   double tv = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE_LOSS);
   if(tv <= 0)
      tv = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   string j = "{" + N("tick_size", SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE), 10);
   j += "," + N("tick_value", tv, 10);
   j += "," + N("vol_min", SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN), 4);
   j += "," + N("vol_max", SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX), 4);
   j += "," + N("vol_step", SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP), 4);
   j += "," + I("digits", SymbolInfoInteger(_Symbol, SYMBOL_DIGITS));
   j += "," + N("point", SymbolInfoDouble(_Symbol, SYMBOL_POINT), 10);
   j += "," + I("stops_level", SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL));
   j += "," + N("contract", SymbolInfoDouble(_Symbol, SYMBOL_TRADE_CONTRACT_SIZE), 2);
   j += "," + I("swap_mode", SymbolInfoInteger(_Symbol, SYMBOL_SWAP_MODE));
   j += "," + N("swap_long", SymbolInfoDouble(_Symbol, SYMBOL_SWAP_LONG), 4);
   j += "," + N("swap_short", SymbolInfoDouble(_Symbol, SYMBOL_SWAP_SHORT), 4);
   j += "," + I("swap_3day", SymbolInfoInteger(_Symbol, SYMBOL_SWAP_ROLLOVER3DAYS));
   j += "," + I("friday_end", FridayEndSeconds());
   return(j + "}");
  }

string BarsJson(const ENUM_TIMEFRAMES tf, const int start, const int count)
  {
   MqlRates r[];
   int got = CopyRates(_Symbol, tf, start, count, r);
   if(got <= 0)
      return("[]");
   int dg = Digs();
   string j = "";
   if(count == 1)
      return("[" + IntegerToString((long)r[0].time) + "," + DoubleToString(r[0].open, dg) + "," + DoubleToString(r[0].high, dg) + "," +
             DoubleToString(r[0].low, dg) + "," + DoubleToString(r[0].close, dg) + "," + IntegerToString(r[0].spread) + "]");
   j = "[";
   for(int i = 0; i < got; i++)
     {
      if(i > 0)
         j += ",";
      j += "[" + IntegerToString((long)r[i].time) + "," + DoubleToString(r[i].open, dg) + "," + DoubleToString(r[i].high, dg) + "," +
           DoubleToString(r[i].low, dg) + "," + DoubleToString(r[i].close, dg) + "," + IntegerToString(r[i].spread) + "]";
     }
   return(j + "]");
  }

string PositionsJson()
  {
   string j = "[";
   int c = 0;
   for(int i = 0; i < PositionsTotal(); i++)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0)
         continue;
      string sym = PositionGetString(POSITION_SYMBOL);
      if(sym != _Symbol)
         continue;
      if(c > 0)
         j += ",";
      j += "{" + Q("ticket", IntegerToString((long)t)) + "," + Q("symbol", sym) + "," + Q("side", PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "BUY" : "SELL");
      j += "," + N("volume", PositionGetDouble(POSITION_VOLUME), 2) + "," + N("price_open", PositionGetDouble(POSITION_PRICE_OPEN), Digs());
      j += "," + N("sl", PositionGetDouble(POSITION_SL), Digs()) + "," + N("tp", PositionGetDouble(POSITION_TP), Digs());
      j += "," + N("profit", PositionGetDouble(POSITION_PROFIT), 2) + "," + I("magic", PositionGetInteger(POSITION_MAGIC)) + "}";
      c++;
     }
   return(j + "]");
  }

string Esc(const string s)
  {
   string r = "";
   int n = StringLen(s);
   for(int i = 0; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(c == '"')
         r += "\\\"";
      else
         if(c == '\\')
            r += "\\\\";
         else
            if(c < 32)
               r += " ";
            else
               r += ShortToString(c);
     }
   return(r);
  }
string Num(const double v, const int d)            { if(!MathIsValidNumber(v)) return("0"); return(DoubleToString(v, d)); }
string Q(const string k, const string v)            { return("\"" + k + "\":\"" + Esc(v) + "\""); }
string N(const string k, const double v, const int d) { return("\"" + k + "\":" + Num(v, d)); }
string I(const string k, const long v)              { return("\"" + k + "\":" + IntegerToString(v)); }

//+------------------------------------------------------------------+
//| HTTP + tiny JSON readers                                         |
//+------------------------------------------------------------------+
int Post(const string path, const string body, string &resp)
  {
   char data[];
   char result[];
   string rh;
   int len = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0)
      ArrayResize(data, len - 1);
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + g_key + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", g_url + path, headers, TIMEOUT_MS, data, result, rh);
   if(code == -1)
     {
      resp = "";
      return(-GetLastError());
     }
   resp = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   return(code);
  }

void HandleError(const int code, const string resp)
  {
   if(code == -4014)
      g_status = "MT5 is blocking the connection. Tools > Options > Expert Advisors > Allow WebRequest for listed URL > add " + g_url;
   else
      if(code < 0)
         g_status = "Cannot reach TEMPOFX (MT5 error " + IntegerToString(-code) + "). Retrying automatically.";
      else
         if(code == 401)
            g_status = "Trading key not recognised. Create a new trading key in TEMPOFX > Bot settings and paste it into this EA's Inputs.";
         else
           {
            string m = JsonString(resp, "error");
            g_status = "TEMPOFX refused: " + (m == "" ? "HTTP " + IntegerToString(code) : m);
           }
   Print("TEMPOFX Trader: ", g_status);
  }

void ShowStatus()
  {
   Comment("TEMPOFX Trader v", TRADER_VERSION, " (build ", TRADER_BUILD, ")  |  LIVE - REAL MONEY  |  magic ", IntegerToString(BOT_MAGIC), "\n",
           "Account #", IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)), "  ", _Symbol, "  |  Bot: ", g_state, "\n",
           g_status, "\n",
           g_reason == "" ? "" : "Last analysis: " + g_reason);
  }

string JsonString(const string s, const string key)
  {
   string k = "\"" + key + "\":\"";
   int p = StringFind(s, k);
   if(p < 0)
      return("");
   p += StringLen(k);
   string out = "";
   int n = StringLen(s);
   for(int i = p; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(c == '\\' && i + 1 < n)
        {
         i++;
         out += ShortToString(StringGetCharacter(s, i));
         continue;
        }
      if(c == '"')
         break;
      out += ShortToString(c);
     }
   return(out);
  }

double JsonDouble(const string s, const string key)
  {
   string k = "\"" + key + "\":";
   int p = StringFind(s, k);
   if(p < 0)
      return(0);
   p += StringLen(k);
   string num = "";
   int n = StringLen(s);
   for(int i = p; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if((c >= '0' && c <= '9') || c == '.' || c == '-' || c == 'e' || c == 'E' || c == '+')
         num += ShortToString(c);
      else
         if(c == ' ' && num == "")
            continue;
         else
            break;
     }
   if(num == "")
      return(0);
   return(StringToDouble(num));
  }
//+------------------------------------------------------------------+


//+------------------------------------------------------------------+
//| 1.2 additions                                                    |
//+------------------------------------------------------------------+
bool JsonBool(const string s, const string key) { return(StringFind(s, "\"" + key + "\":true") >= 0); }

// End of the broker's last Friday trading session, in seconds after midnight (broker server time). 0 if unknown.
long FridayEndSeconds()
  {
   datetime from = 0, to = 0;
   long best = 0;
   for(uint i = 0; i < 10; i++)
     {
      if(!SymbolInfoSessionTrade(_Symbol, FRIDAY, i, from, to))
         break;
      if((long)to > best)
         best = (long)to;
     }
   return(best);
  }

// Minutes until the broker's Friday close, or -1 when it is not Friday or the hours are unknown.
int MinutesToFridayClose()
  {
   MqlDateTime t;
   TimeToStruct(TimeTradeServer(), t);
   long end = FridayEndSeconds();
   if(t.day_of_week != FRIDAY || end <= 0)
      return(-1);
   long now = t.hour * 3600 + t.min * 60 + t.sec;
   return((int)((end - now) / 60));
  }

// Queue a report so it survives a dropped connection; sent oldest first on the next timer.
void QueuePost(const string path, const string body)
  {
   int n = ArraySize(g_qPath);
   if(n >= 300)
      return;
   ArrayResize(g_qPath, n + 1);
   ArrayResize(g_qBody, n + 1);
   g_qPath[n] = path;
   g_qBody[n] = body;
  }
void FlushQueue()
  {
   int sent = 0;
   while(ArraySize(g_qPath) > 0 && sent < 12)
     {
      sent++;
      string r = "";
      int code = Post(g_qPath[0], g_qBody[0], r);
      if(code != 200 && code != 400 && code != 403)
         return; // try again later; 400/403 are dropped so a bad report cannot block the queue
      ArrayRemove(g_qPath, 0, 1);
      ArrayRemove(g_qBody, 0, 1);
     }
  }

void ManageReport(const string action, const ulong ticket, const bool ok, const double sl, const double price, const string msg)
  {
   string j = "{" + Base() + "," + Q("action", action) + "," + Q("ticket", IntegerToString((long)ticket)) + ",\"ok\":" + (ok ? "true" : "false");
   j += "," + N("sl", sl, Digs()) + "," + N("price", price, Digs()) + "," + Q("message", msg) + "}";
   QueuePost("/api/engine/manage", j);
  }

// Break-even and the Friday close for this Trader's own positions only (magic 20261204, this symbol).
void ManagePositions()
  {
   if(!g_mgOn)
      return;
   int toClose = MinutesToFridayClose();
   bool weekend = g_weekendClose && (g_closeNow || (toClose >= 0 && toClose <= g_fridayCloseMin));
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0 || PositionGetInteger(POSITION_MAGIC) != BOT_MAGIC || PositionGetString(POSITION_SYMBOL) != _Symbol)
         continue;
      bool buy = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
      double open = PositionGetDouble(POSITION_PRICE_OPEN), sl = PositionGetDouble(POSITION_SL), tp = PositionGetDouble(POSITION_TP);
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID), ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), pt = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
      if(weekend)
        {
         bool ok = trade.PositionClose(t);
         ManageReport("weekend_close", t, ok, sl, buy ? bid : ask, trade.ResultRetcodeDescription());
         Print("TEMPOFX Trader: weekend close of ", t, ok ? " done" : " FAILED: " + trade.ResultRetcodeDescription());
         continue;
        }
      if(g_beR <= 0 || sl <= 0)
         continue;
      bool lossSide = buy ? (sl < open - pt / 2) : (sl > open + pt / 2); // stop still below (buy) / above (sell) the entry
      if(!lossSide)
         continue;
      double risk = MathAbs(open - sl), fav = buy ? bid - open : open - ask;
      if(risk <= 0 || fav < g_beR * risk)
         continue;
      double newSl = NormalizeDouble(open, Digs());
      long stops = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL), frz = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_FREEZE_LEVEL);
      if(frz > stops)
         stops = frz;
      if(buy ? (bid - newSl) < stops * pt : (newSl - ask) < stops * pt)
         continue; // too close to the price for the broker right now; tried again on the next price change
      bool ok = trade.PositionModify(t, newSl, tp);
      ManageReport("break_even", t, ok, newSl, buy ? bid : ask, trade.ResultRetcodeDescription());
      Print("TEMPOFX Trader: break-even on ", t, ok ? " done" : " FAILED: " + trade.ResultRetcodeDescription());
     }
  }

// After a start or restart: send this Trader's positions and its deals from the last 7 days, so TEMPOFX can match
// every order number (#id) with what really happened in MT5.
void Reconcile()
  {
   g_reconciled = true;
   if(!HistorySelect(TimeCurrent() - 7 * 86400, TimeCurrent() + 86400))
      return;
   string j = "{" + Base() + ",\"deals\":[";
   int c = 0;
   for(int i = HistoryDealsTotal() - 1; i >= 0 && c < 300; i--)
     {
      ulong d = HistoryDealGetTicket(i);
      if(d == 0 || HistoryDealGetInteger(d, DEAL_MAGIC) != BOT_MAGIC)
         continue;
      if(c > 0)
         j += ",";
      j += "{" + Q("deal", IntegerToString((long)d)) + "," + Q("position", IntegerToString(HistoryDealGetInteger(d, DEAL_POSITION_ID))) + "," + I("entry", HistoryDealGetInteger(d, DEAL_ENTRY));
      j += "," + I("magic", HistoryDealGetInteger(d, DEAL_MAGIC)) + "," + N("price", HistoryDealGetDouble(d, DEAL_PRICE), Digs()) + "," + I("time", (long)HistoryDealGetInteger(d, DEAL_TIME));
      j += "," + Q("comment", HistoryDealGetString(d, DEAL_COMMENT)) + "}";
      c++;
     }
   j += "],\"positions\":" + PositionsJson() + "}";
   QueuePost("/api/engine/reconcile", j);
  }

// Economic calendar from MT5's built-in calendar, one currency per timer so the Trader never freezes.
void CalendarStep()
  {
   if(g_calIdx < 0 || g_calIdx >= ArraySize(g_calCur))
     { g_calIdx = -1; return; }
   string cur = g_calCur[g_calIdx];
   StringTrimLeft(cur);
   StringTrimRight(cur);
   MqlCalendarValue vals[];
   long off = (long)(TimeTradeServer() - TimeGMT());
   int n = CalendarValueHistory(vals, g_calFrom, g_calTo, NULL, cur);
   string j = "";
   int c = 0;
   for(int i = 0; i < n; i++)
     {
      MqlCalendarEvent ev;
      if(!CalendarEventById(vals[i].event_id, ev))
         continue;
      if(c > 0)
         j += ",";
      j += "{" + Q("id", IntegerToString((long)vals[i].id)) + "," + Q("event_id", IntegerToString((long)vals[i].event_id)) + "," + I("time", (long)vals[i].time - off);
      j += "," + Q("currency", cur) + "," + I("importance", (long)ev.importance) + "," + Q("name", ev.name) + "," + Q("url", ev.source_url);
      j += "," + CalNum("actual", vals[i].actual_value) + "," + CalNum("forecast", vals[i].forecast_value) + "," + CalNum("previous", vals[i].prev_value) + "," + CalNum("revised", vals[i].revised_prev_value) + "}";
      c++;
      if(c >= 200)
        { SendCalendar(j, false); j = ""; c = 0; }
     }
   g_calIdx++;
   bool last = g_calIdx >= ArraySize(g_calCur);
   SendCalendar(j, last);
   if(last)
      g_calIdx = -1;
  }
string CalNum(const string k, const long v) { if(v == LONG_MIN) return("\"" + k + "\":null"); return(N(k, v / 1000000.0, 6)); }
void SendCalendar(const string items, const bool done)
  {
   string j = "{" + Base() + ",\"events\":[" + items + "],\"done\":" + (done ? "true" : "false") + ",\"history\":" + (g_calHistory ? "true" : "false") + "}";
   QueuePost("/api/news/calendar", j);
  }
