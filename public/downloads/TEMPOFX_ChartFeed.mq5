//+------------------------------------------------------------------+
//|                                           TEMPOFX_ChartFeed.mq5   |
//|      TEMPOFX Chart Feed - sends this chart's market data only     |
//|                                     https://tempofx.onrender.com  |
//+------------------------------------------------------------------+
//
// READ-ONLY. This Expert Advisor contains no trading code at all: it
// cannot open, change or close orders or positions. It does not read
// your balance, positions or history either.
//
// It sends, for the symbol of the chart it is attached to:
//   - MT5's own candles on M1, M5, M15, M30, H1, H4 and D1, with tick volume
//   - Bid and Ask, about once a second while prices move
//   - MT5's own MA 50 (EMA), RSI 14 and ATR 14 values on the last closed
//     candle, so TEMPOFX can check its chart calculations against MT5.
//
// Version 1.2 adds Market Watch:
//   - the list of instruments your broker offers on this account (name,
//     description, group, digits, contract size, tick size and value,
//     volume limits, trading mode), every 6 hours;
//   - Bid, Ask, today's high/low/open and the trading session for the
//     instruments in MT5's own Market Watch, every 3 seconds;
//   - when you open another instrument on the TEMPOFX Chart page, that
//     instrument's candles M1-D1 and its Bid/Ask.
// When you star an instrument in TEMPOFX, this add-on shows it in MT5's
// Market Watch so MT5 sends its prices. That is the only change it makes.
//
// It identifies itself with a Chart Feed key (starts with tfxc_) that
// you create on the Chart page in TEMPOFX. That key can only send
// market data. It never sends your MT5 password.
//
// Use it on its own chart (for example a second EURUSD chart): MT5
// allows one Expert Advisor per chart, and the Bridge and the Trader
// keep their own charts.
//
// One-time MT5 setting (already done for the Bridge): Tools -> Options ->
// Expert Advisors -> "Allow WebRequest for listed URL":
//    https://tempofx.onrender.com
//
#property copyright   "TEMPOFX"
#property link        "https://tempofx.onrender.com"
#property version     "1.21"
#property description "TEMPOFX Chart Feed (read-only market data)"
#property description "Sends this chart's candles M1-D1, Bid/Ask, MT5 indicator values and your broker's Market Watch."
#property description "Contains no trading code. Never sends your password or account data."

input string InpChartKey  = "";                             // TEMPOFX Chart Feed key (tfxc_...)
input string InpServerUrl = "https://tempofx.onrender.com"; // TEMPOFX address

#define FEED_VERSION   "1.21"
#define CATCHUP_MAX    500     // closed candles re-sent per timeframe after a disconnection
#define NTF            7
#define CHUNK          500     // history candles per request
#define HEARTBEAT_SEC  15      // send at least this often, even when prices do not move
#define TIMEOUT_FIRST  60000   // TEMPOFX may need up to a minute to wake up
#define TIMEOUT_LIVE   15000
#define WATCH_SEC      3       // Market Watch prices at most this often
#define WATCH_FULL_SEC 60      // every price re-sent at least this often
#define WATCH_MAX      200     // instruments with prices per request
#define CATALOG_CHUNK  80      // instruments described per request
#define CATALOG_HOURS  6
#define XCHUNK         500

ENUM_TIMEFRAMES g_tf[NTF]   = {PERIOD_M1, PERIOD_M5, PERIOD_M15, PERIOD_M30, PERIOD_H1, PERIOD_H4, PERIOD_D1};
int             g_min[NTF]  = {1, 5, 15, 30, 60, 240, 1440};
int             g_hist[NTF] = {4320, 3000, 2000, 1500, 1500, 1000, 500};

int      g_ma[NTF];
int      g_rsi[NTF];
int      g_atr[NTF];
datetime g_barTime[NTF];       // open time of the forming bar last seen, per timeframe
datetime g_lastClosed[NTF];    // newest closed bar TEMPOFX has confirmed, per timeframe
bool     g_newBar[NTF];        // a bar just closed and has not been sent yet
int      g_histSent[NTF];      // history candles already sent, per timeframe
int      g_histTries[NTF];
int      g_histTf      = 0;    // timeframe whose history is being sent
bool     g_ready       = false;
bool     g_busy        = false;
bool     g_connected   = false;
long     g_lastTickMsc = 0;
datetime g_lastSend    = 0;
datetime g_lastInd     = 0;
string   g_url         = "";
string   g_key         = "";
string   g_status      = "Starting...";
int      g_okCount     = 0;
int      g_failCount   = 0;
datetime g_retryAt     = 0;
// Market Watch
datetime g_lastWatch   = 0;
datetime g_lastFull    = 0;
datetime g_catalogAt   = 0;    // last complete catalog
int      g_catPos      = -1;   // next instrument of the catalog being sent (-1: none in progress)
int      g_catSent     = 0;
string   g_qName[];
long     g_qMsc[];
double   g_qOpen[];
// another instrument opened on the TEMPOFX Chart page
string   g_x           = "";
datetime g_xBarTime[NTF];
int      g_xHistSent[NTF];
int      g_xHistTries[NTF];
int      g_xHistTf     = NTF;
long     g_xMsc        = 0;
int      g_xHist[NTF]  = {1440, 1500, 1000, 800, 1000, 600, 400};
int      g_xDoneTf     = 0;      // timeframe whose history finished in the request being sent

//+------------------------------------------------------------------+
int OnInit()
  {
   g_url = InpServerUrl;
   StringTrimLeft(g_url);
   StringTrimRight(g_url);
   while(StringLen(g_url) > 0 && StringSubstr(g_url, StringLen(g_url) - 1, 1) == "/")
      g_url = StringSubstr(g_url, 0, StringLen(g_url) - 1);
   for(int i = 0; i < NTF; i++)
     {
      g_ma[i] = INVALID_HANDLE;
      g_rsi[i] = INVALID_HANDLE;
      g_atr[i] = INVALID_HANDLE;
     }
   g_key = InpChartKey;
   StringTrimLeft(g_key);
   StringTrimRight(g_key);
   if(StringLen(g_key) < 25 || StringSubstr(g_key, 0, 5) != "tfxc_")
     {
      g_status = "No Chart Feed key yet. In TEMPOFX open Chart, tap 'Create Chart Feed key', copy it, then paste it here: right-click chart > Expert list > Properties > Inputs.";
      ShowStatus();
      Print("TEMPOFX Chart Feed: ", g_status);
      return(INIT_SUCCEEDED);
     }
   for(int i = 0; i < NTF; i++)
     {
      g_ma[i]  = iMA(_Symbol, g_tf[i], 50, 0, MODE_EMA, PRICE_CLOSE);
      g_rsi[i] = iRSI(_Symbol, g_tf[i], 14, PRICE_CLOSE);
      g_atr[i] = iATR(_Symbol, g_tf[i], 14);
      g_barTime[i] = 0;
      g_lastClosed[i] = 0;
      g_newBar[i] = false;
      g_histSent[i] = 0;
      g_histTries[i] = 0;
     }
   g_ready = true;
   g_status = "Connecting to TEMPOFX...";
   ShowStatus();
   EventSetMillisecondTimer(1000);
   return(INIT_SUCCEEDED);
  }

//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
   for(int i = 0; i < NTF; i++)
     {
      if(g_ma[i] != INVALID_HANDLE)
         IndicatorRelease(g_ma[i]);
      if(g_rsi[i] != INVALID_HANDLE)
         IndicatorRelease(g_rsi[i]);
      if(g_atr[i] != INVALID_HANDLE)
         IndicatorRelease(g_atr[i]);
     }
   Comment("");
  }

//+------------------------------------------------------------------+
void OnTick()
  {
   // Nothing here on purpose: the Chart Feed never trades. Sending happens on the timer.
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   if(!g_ready || g_busy)
      return;
   if(g_retryAt > 0 && TimeLocal() < g_retryAt)
      return;
   g_busy = true;
   Step();
   g_busy = false;
  }

//+------------------------------------------------------------------+
//| One step: live data when it changed (or a heartbeat), plus one   |
//| chunk of history until every timeframe has been sent once.       |
//+------------------------------------------------------------------+
void Step()
  {
   MqlTick tick;
   bool haveTick = SymbolInfoTick(_Symbol, tick);
   bool moved = haveTick && tick.time_msc != g_lastTickMsc;
   bool anyNew = false;
   for(int i = 0; i < NTF; i++)
     {
      datetime t0 = iTime(_Symbol, g_tf[i], 0);
      if(t0 > 0 && t0 != g_barTime[i])
        {
         if(g_barTime[i] != 0)
           {
            g_newBar[i] = true;
            anyNew = true;
           }
         else
            g_lastClosed[i] = iTime(_Symbol, g_tf[i], 1);   // history covers everything before this
         g_barTime[i] = t0;
        }
     }
   bool history = g_histTf < NTF;
   bool heartbeat = TimeLocal() - g_lastSend >= HEARTBEAT_SEC;
   bool watchDue = g_connected && TimeLocal() - g_lastWatch >= WATCH_SEC;
   if(g_connected && g_catPos < 0 && (g_catalogAt == 0 || TimeLocal() - g_catalogAt >= CATALOG_HOURS * 3600))
     {
      g_catPos = 0;
      g_catSent = 0;
     }
   bool catalog = g_catPos >= 0;
   bool xDue = false;
   if(g_x != "")
     {
      MqlTick xt;
      if(g_xHistTf < NTF || (SymbolInfoTick(g_x, xt) && xt.time_msc != g_xMsc))
         xDue = true;
     }
   if(!moved && !anyNew && !history && !heartbeat && !watchDue && !catalog && !xDue)
      return;

   string body = "{" + Q("login", IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))) + ","
                 + Q("server", AccountInfoString(ACCOUNT_SERVER)) + ","
                 + Q("symbol", _Symbol) + ","
                 + Q("version", FEED_VERSION) + ","
                 + I("digits", (long)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS)) + ","
                 + N("point", SymbolInfoDouble(_Symbol, SYMBOL_POINT), 10) + ","
                 + I("gmt_offset", (long)TimeTradeServer() - (long)TimeGMT()) + ","
                 + I("server_time", (long)TimeTradeServer()) + ","          // TEMPOFX works out the broker clock from this, not from this computer's clock
                 + "\"mt5_connected\":" + (TerminalInfoInteger(TERMINAL_CONNECTED) != 0 ? "true" : "false");
   int dg = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   if(haveTick && tick.bid > 0 && tick.ask > 0)
      body += "," + N("bid", tick.bid, dg) + "," + N("ask", tick.ask, dg) + "," + I("tick_time", (long)(tick.time_msc / 1000));

   // forming candle on every timeframe
   body += ",\"forming\":{";
   bool first = true;
   for(int i = 0; i < NTF; i++)
     {
      MqlRates r[];
      if(CopyRates(_Symbol, g_tf[i], 0, 1, r) == 1)
        {
         body += (first ? "" : ",") + "\"" + IntegerToString(g_min[i]) + "\":" + Bar(r[0], dg);
         first = false;
        }
     }
   body += "}";

   // closed candles: the ones that just closed, plus one history chunk
   string bars = "";
   int doneTf = 0;
   int histAdded = 0;           // history candles added to this request (sent again if it fails)
   for(int i = 0; i < NTF; i++)
     {
      string list = "";
      if(g_newBar[i])
        {
         // every candle that closed since the last one TEMPOFX confirmed (fills gaps after a disconnection)
         int cnt = 2;
         if(g_lastClosed[i] > 0)
           {
            int sh = iBarShift(_Symbol, g_tf[i], g_lastClosed[i], false);
            cnt = (sh < 1) ? CATCHUP_MAX : MinI(sh, CATCHUP_MAX);
           }
         MqlRates r[];
         int n = CopyRates(_Symbol, g_tf[i], 1, MaxI(cnt, 1), r);
         for(int k = 0; k < n; k++)
            list += (list == "" ? "" : ",") + Bar(r[k], dg);
        }
      if(history && i == g_histTf)
        {
         int total = MinI(g_hist[i], Bars(_Symbol, g_tf[i]) - 1);
         int count = MinI(CHUNK, total - g_histSent[i]);
         if(count > 0)
           {
            MqlRates r[];
            int n = CopyRates(_Symbol, g_tf[i], 1 + g_histSent[i], count, r);
            if(n > 0)
              {
               for(int k = 0; k < n; k++)
                  list += (list == "" ? "" : ",") + Bar(r[k], dg);
               g_histSent[i] += n;
               histAdded = n;
              }
            else
               g_histTries[i]++;   // MT5 may still be downloading history; try again next second
           }
         if(count <= 0 || g_histSent[i] >= total || g_histTries[i] > 30)
            doneTf = g_min[i];
        }
      if(list != "")
         bars += (bars == "" ? "" : ",") + "\"" + IntegerToString(g_min[i]) + "\":[" + list + "]";
     }
   if(bars != "")
      body += ",\"bars\":{" + bars + "}";
   if(doneTf > 0)
      body += "," + I("history_done", doneTf);

   // MT5's own indicator values on the last closed candle (on new candles and every heartbeat)
   if(anyNew || TimeLocal() - g_lastInd >= HEARTBEAT_SEC)
     {
      string ind = "";
      for(int i = 0; i < NTF; i++)
        {
         double ma[], rsi[], atr[];
         if(CopyBuffer(g_ma[i], 0, 1, 1, ma) == 1 && CopyBuffer(g_rsi[i], 0, 1, 1, rsi) == 1 && CopyBuffer(g_atr[i], 0, 1, 1, atr) == 1)
           {
            datetime t1 = iTime(_Symbol, g_tf[i], 1);
            if(t1 > 0)
               ind += (ind == "" ? "" : ",") + "\"" + IntegerToString(g_min[i]) + "\":{" + I("t", (long)t1) + ","
                      + N("ma", ma[0], dg + 2) + "," + N("rsi", rsi[0], 4) + "," + N("atr", atr[0], dg + 2) + "}";
           }
        }
      if(ind != "")
         body += ",\"ind\":{" + ind + "}";
      g_lastInd = TimeLocal();
     }
   // Market Watch: prices of the instruments in MT5's Market Watch (changed ones, all of them every minute)
   bool fullWatch = false;
   if(watchDue)
     {
      fullWatch = TimeLocal() - g_lastFull >= WATCH_FULL_SEC;
      string q = WatchQuotes(fullWatch);
      if(q != "")
         body += ",\"quotes\":[" + q + "]";
      g_lastWatch = TimeLocal();
     }
   // Market Watch: one part of the broker's instrument list
   int catFrom = g_catPos, catCount = 0;
   if(catalog)
      body += "," + CatalogPart(catCount);
   // another instrument opened on the TEMPOFX Chart page
   int xAdded = 0;
   if(g_x != "")
      body += XPart(xAdded);
   body += "}";

   if(!g_connected)
     {
      g_status = "Sending to TEMPOFX (" + IntegerToString(StringLen(body) / 1024) + " KB)...";
      ShowStatus();
     }
   string resp = "";
   int code = Post(body, resp, g_connected ? TIMEOUT_LIVE : TIMEOUT_FIRST);
   if(code == 200)
     {
      g_connected = true;
      g_okCount++;
      g_failCount = 0;
      g_retryAt = 0;
      g_lastSend = TimeLocal();
      if(haveTick)
         g_lastTickMsc = tick.time_msc;
      for(int i = 0; i < NTF; i++)
        {
         if(g_newBar[i])
            g_lastClosed[i] = iTime(_Symbol, g_tf[i], 1);
         g_newBar[i] = false;
        }
      if(doneTf > 0)
         g_histTf++;
      if(fullWatch)
         g_lastFull = TimeLocal();
      if(catalog && catCount >= 0)
        {
         g_catPos = catFrom + catCount;
         if(g_catPos >= SymbolsTotal(false))
           {
            g_catPos = -1;
            g_catalogAt = TimeLocal();
           }
        }
      XAccepted();
      HandleReply(resp);
      if(g_histTf < NTF)
         g_status = "Connected. Sending price history: " + TfName(g_histTf) + " (" + IntegerToString(g_histTf + 1) + " of 7)";
      else
         if(TerminalInfoInteger(TERMINAL_CONNECTED) == 0)
            g_status = "MT5 is not connected to the broker. TEMPOFX shows prices as delayed until MT5 reconnects.";
         else
            g_status = "Live. Last update " + TimeToString(TimeLocal(), TIME_SECONDS) + " (computer time)";
     }
   else
     {
      // the history chunk was not accepted: send it again
      if(history && g_histTf < NTF)
         g_histSent[g_histTf] = MaxI(0, g_histSent[g_histTf] - histAdded);
      if(g_x != "" && g_xHistTf < NTF)
         g_xHistSent[g_xHistTf] = MaxI(0, g_xHistSent[g_xHistTf] - xAdded);
      g_lastFull = 0;   // prices may be lost: send them all again next time
      g_connected = false;
      g_failCount++;
      int wait = MinI(60, 2 * g_failCount);   // back off: 2 s, 4 s, ... up to 60 s
      g_retryAt = TimeLocal() + wait;
      HandleError(code, resp, wait);
     }
   ShowStatus();
  }

//+------------------------------------------------------------------+
//| Market Watch: prices of the instruments in MT5's Market Watch     |
//+------------------------------------------------------------------+
int QIndex(const string name)
  {
   int n = ArraySize(g_qName);
   for(int i = 0; i < n; i++)
      if(g_qName[i] == name)
         return(i);
   ArrayResize(g_qName, n + 1);
   ArrayResize(g_qMsc, n + 1);
   ArrayResize(g_qOpen, n + 1);
   g_qName[n] = name;
   g_qMsc[n] = 0;
   g_qOpen[n] = 0;
   return(n);
  }

bool InSession(const string name)
  {
   MqlDateTime dt;
   datetime now = TimeTradeServer();
   TimeToStruct(now, dt);
   int sec = dt.hour * 3600 + dt.min * 60 + dt.sec;
   datetime from, to;
   for(int k = 0; k < 10; k++)
     {
      if(!SymbolInfoSessionTrade(name, (ENUM_DAY_OF_WEEK)dt.day_of_week, k, from, to))
         break;
      int f = (int)(from % 86400), t = (int)(to % 86400);
      if(to - from >= 86400)
         return(true);
      if(t == 0)
         t = 86400;
      if(sec >= f && sec < t)
         return(true);
     }
   return(false);
  }

string WatchQuotes(const bool full)
  {
   string out = "";
   int total = MinI(SymbolsTotal(true), WATCH_MAX);
   uint started = GetTickCount();
   for(int i = 0; i < total; i++)
     {
      if(GetTickCount() - started > 1500)
         break;                                   // never hold MT5 up: the rest goes in the next request
      string name = SymbolName(i, true);
      if(name == "")
         continue;
      MqlTick t;
      if(!SymbolInfoTick(name, t) || t.bid <= 0 || t.ask <= 0)
         continue;
      int k = QIndex(name);
      if(!full && t.time_msc == g_qMsc[k])
         continue;
      int dg = (int)SymbolInfoInteger(name, SYMBOL_DIGITS);
      out += (out == "" ? "" : ",") + "[\"" + Esc(name) + "\"," + Num(t.bid, dg) + "," + Num(t.ask, dg) + "," + IntegerToString((long)(t.time_msc / 1000)) + ","
             + "0," + Num(SymbolInfoDouble(name, SYMBOL_BIDHIGH), dg) + "," + Num(SymbolInfoDouble(name, SYMBOL_BIDLOW), dg) + ","
             + (InSession(name) ? "1" : "0") + "," + Num(SymbolInfoDouble(name, SYMBOL_PRICE_CHANGE), 4) + "]";   // MT5's own daily change %
      g_qMsc[k] = t.time_msc;
     }
   return(out);
  }

//+------------------------------------------------------------------+
//| Market Watch: one part of the broker's instrument list            |
//+------------------------------------------------------------------+
string CatalogPart(int &count)
  {
   int total = SymbolsTotal(false);
   string items = "";
   count = 0;
   for(int i = g_catPos; i < total && count < CATALOG_CHUNK; i++)
     {
      string name = SymbolName(i, false);
      count++;
      if(name == "")
         continue;
      int dg = (int)SymbolInfoInteger(name, SYMBOL_DIGITS);
      items += (items == "" ? "" : ",") + "[\"" + Esc(name) + "\",\"" + Esc(SymbolInfoString(name, SYMBOL_DESCRIPTION)) + "\",\"" + Esc(SymbolInfoString(name, SYMBOL_PATH)) + "\","
               + IntegerToString(dg) + "," + Num(SymbolInfoDouble(name, SYMBOL_POINT), 10) + "," + Num(SymbolInfoDouble(name, SYMBOL_TRADE_CONTRACT_SIZE), 2) + ","
               + Num(SymbolInfoDouble(name, SYMBOL_TRADE_TICK_SIZE), 10) + "," + Num(SymbolInfoDouble(name, SYMBOL_TRADE_TICK_VALUE), 6) + ","
               + Num(SymbolInfoDouble(name, SYMBOL_VOLUME_MIN), 4) + "," + Num(SymbolInfoDouble(name, SYMBOL_VOLUME_MAX), 2) + "," + Num(SymbolInfoDouble(name, SYMBOL_VOLUME_STEP), 4) + ","
               + IntegerToString(SymbolInfoInteger(name, SYMBOL_TRADE_MODE)) + ",\"" + Esc(SymbolInfoString(name, SYMBOL_CURRENCY_BASE)) + "\",\""
               + Esc(SymbolInfoString(name, SYMBOL_CURRENCY_PROFIT)) + "\",\"" + Esc(SymbolInfoString(name, SYMBOL_CURRENCY_MARGIN)) + "\","
               + (SymbolInfoInteger(name, SYMBOL_SELECT) != 0 ? "1" : "0") + "]";
     }
   bool first = g_catPos == 0;
   bool done = g_catPos + count >= total;
   return("\"catalog\":{\"first\":" + (first ? "true" : "false") + ",\"done\":" + (done ? "true" : "false") + "," + I("total", total) + ",\"items\":[" + items + "]}");
  }

//+------------------------------------------------------------------+
//| Another instrument opened on the TEMPOFX Chart page               |
//+------------------------------------------------------------------+
void XStart(const string name)
  {
   g_x = name;
   g_xMsc = 0;
   g_xHistTf = 0;
   for(int i = 0; i < NTF; i++)
     {
      g_xBarTime[i] = 0;
      g_xHistSent[i] = 0;
      g_xHistTries[i] = 0;
     }
   if(name != "")
      SymbolSelect(name, true);
  }

string XPart(int &added)
  {
   added = 0;
   if(g_x == "" || !SymbolInfoInteger(g_x, SYMBOL_SELECT))
      return("");
   int dg = (int)SymbolInfoInteger(g_x, SYMBOL_DIGITS);
   string o = ",\"x\":{" + Q("symbol", g_x) + "," + I("digits", dg) + "," + N("point", SymbolInfoDouble(g_x, SYMBOL_POINT), 10);
   MqlTick t;
   if(SymbolInfoTick(g_x, t) && t.bid > 0 && t.ask > 0)
     {
      o += "," + N("bid", t.bid, dg) + "," + N("ask", t.ask, dg) + "," + I("tick_time", (long)(t.time_msc / 1000));
      g_xMsc = t.time_msc;
     }
   string fm = "", bars = "";
   int doneTf = 0;
   for(int i = 0; i < NTF; i++)
     {
      MqlRates r[];
      if(CopyRates(g_x, g_tf[i], 0, 1, r) == 1)
         fm += (fm == "" ? "" : ",") + "\"" + IntegerToString(g_min[i]) + "\":" + Bar(r[0], dg);
      string list = "";
      datetime t0 = iTime(g_x, g_tf[i], 0);
      if(t0 > 0 && g_xBarTime[i] != 0 && t0 != g_xBarTime[i])
        {
         MqlRates c[];
         int n = CopyRates(g_x, g_tf[i], 1, 2, c);   // the candle that just closed (and the one before, in case of a gap)
         for(int k = 0; k < n; k++)
            list += (list == "" ? "" : ",") + Bar(c[k], dg);
        }
      if(t0 > 0)
         g_xBarTime[i] = t0;
      if(i == g_xHistTf)
        {
         int total = MinI(g_xHist[i], Bars(g_x, g_tf[i]) - 1);
         int count = MinI(XCHUNK, total - g_xHistSent[i]);
         if(count > 0)
           {
            MqlRates h[];
            int n = CopyRates(g_x, g_tf[i], 1 + g_xHistSent[i], count, h);
            if(n > 0)
              {
               for(int k = 0; k < n; k++)
                  list += (list == "" ? "" : ",") + Bar(h[k], dg);
               g_xHistSent[i] += n;
               added = n;
              }
            else
               g_xHistTries[i]++;   // MT5 may still be downloading this instrument's history
           }
         if(count <= 0 || g_xHistSent[i] >= total || g_xHistTries[i] > 30)
            doneTf = g_min[i];
        }
      if(list != "")
         bars += (bars == "" ? "" : ",") + "\"" + IntegerToString(g_min[i]) + "\":[" + list + "]";
     }
   o += ",\"forming\":{" + fm + "}";
   if(bars != "")
      o += ",\"bars\":{" + bars + "}";
   if(doneTf > 0)
     {
      o += "," + I("history_done", doneTf);
      g_xDoneTf = doneTf;
     }
   else
      g_xDoneTf = 0;
   return(o + "}");
  }

void XAccepted()
  {
   if(g_xDoneTf > 0 && g_xHistTf < NTF)
      g_xHistTf++;
   g_xDoneTf = 0;
  }

//+------------------------------------------------------------------+
//| TEMPOFX's answer: instruments to show in MT5's Market Watch and   |
//| the instrument a member opened on the Chart page                  |
//+------------------------------------------------------------------+
void HandleReply(const string resp)
  {
   int p = StringFind(resp, "\"want\":[");
   if(p >= 0)
     {
      int e = StringFind(resp, "]", p);
      string list = StringSubstr(resp, p + 8, e - p - 8);
      string parts[];
      int n = StringSplit(list, ',', parts);
      for(int i = 0; i < n && i < 25; i++)
        {
         string name = parts[i];
         StringReplace(name, "\"", "");
         StringTrimLeft(name);
         StringTrimRight(name);
         if(name != "" && !SymbolInfoInteger(name, SYMBOL_SELECT))
            SymbolSelect(name, true);   // shows it in MT5's Market Watch so MT5 sends its prices
        }
     }
   if(StringFind(resp, "\"chart\":") >= 0)
     {
      string c = JsonString(resp, "chart");
      if(c == _Symbol)
         c = "";
      if(c != g_x)
         XStart(c);
     }
   if(StringFind(resp, "\"catalog\":\"send\"") >= 0 && g_catPos < 0)
     {
      g_catPos = 0;
      g_catSent = 0;
     }
  }

//+------------------------------------------------------------------+
int MinI(const int a, const int b) { return(a < b ? a : b); }
int MaxI(const int a, const int b) { return(a > b ? a : b); }

//+------------------------------------------------------------------+
string TfName(const int i)
  {
   string names[NTF] = {"M1", "M5", "M15", "M30", "H1", "H4", "D1"};
   if(i < 0 || i >= NTF)
      return("");
   return(names[i]);
  }

//+------------------------------------------------------------------+
string Bar(const MqlRates &r, const int dg)
  {
   return("[" + IntegerToString((long)r.time) + "," + Num(r.open, dg) + "," + Num(r.high, dg) + "," + Num(r.low, dg) + ","
          + Num(r.close, dg) + "," + IntegerToString(r.tick_volume) + "," + IntegerToString(r.spread) + "]");
  }

//+------------------------------------------------------------------+
int Post(const string body, string &resp, const int timeout)
  {
   char data[];
   char result[];
   string resultHeaders;
   int len = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0)
      ArrayResize(data, len - 1);   // drop the closing zero
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + g_key + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", g_url + "/api/chart/feed", headers, timeout, data, result, resultHeaders);
   if(code == -1)
     {
      resp = "";
      return(-GetLastError());
     }
   resp = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   return(code);
  }

//+------------------------------------------------------------------+
void HandleError(const int code, const string resp, const int wait)
  {
   if(code == -4014)
      g_status = "MT5 is blocking the connection. Fix: Tools > Options > Expert Advisors > tick 'Allow WebRequest for listed URL' and add " + g_url;
   else
      if(code < 0)
         g_status = "Cannot reach TEMPOFX (MT5 error " + IntegerToString(-code) + "). Retrying in " + IntegerToString(wait) + " s.";
      else
         if(code == 401)
            g_status = "Chart Feed key not recognised. Create a new key on the Chart page in TEMPOFX and paste it into this EA's inputs.";
         else
           {
            string msg = JsonString(resp, "error");
            if(msg == "")
               msg = "HTTP " + IntegerToString(code);
            g_status = "TEMPOFX did not accept the data: " + msg + ". Retrying in " + IntegerToString(wait) + " s.";
           }
   if(g_failCount <= 3 || g_failCount % 20 == 0)
      Print("TEMPOFX Chart Feed: ", g_status);
  }

//+------------------------------------------------------------------+
void ShowStatus()
  {
   Comment("TEMPOFX Chart Feed v", FEED_VERSION, " (read-only market data, never trades)\n",
           _Symbol, " - account #", IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)), "  ", AccountInfoString(ACCOUNT_SERVER), "\n",
           g_status);
  }

//+------------------------------------------------------------------+
//| JSON helpers                                                     |
//+------------------------------------------------------------------+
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

string Num(const double v, const int digits)
  {
   if(!MathIsValidNumber(v))
      return("0");
   return(DoubleToString(v, digits));
  }

string Q(const string key, const string value)   { return("\"" + key + "\":\"" + Esc(value) + "\""); }
string N(const string key, const double v, int d) { return("\"" + key + "\":" + Num(v, d)); }
string I(const string key, const long v)          { return("\"" + key + "\":" + IntegerToString(v)); }

string JsonString(const string s, const string key)
  {
   string k = "\"" + key + "\":\"";
   int p = StringFind(s, k);
   if(p < 0)
      return("");
   p += StringLen(k);
   int e = StringFind(s, "\"", p);
   if(e < 0)
      return("");
   return(StringSubstr(s, p, e - p));
  }
//+------------------------------------------------------------------+
