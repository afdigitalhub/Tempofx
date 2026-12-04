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
#property version     "1.10"
#property description "TEMPOFX Chart Feed (read-only market data)"
#property description "Sends this chart's candles M1-D1 with tick volume, Bid/Ask and MT5 indicator values."
#property description "Contains no trading code. Never sends your password or account data."

input string InpChartKey  = "";                             // TEMPOFX Chart Feed key (tfxc_...)
input string InpServerUrl = "https://tempofx.onrender.com"; // TEMPOFX address

#define FEED_VERSION   "1.1"
#define CATCHUP_MAX    500     // closed candles re-sent per timeframe after a disconnection
#define NTF            7
#define CHUNK          500     // history candles per request
#define HEARTBEAT_SEC  15      // send at least this often, even when prices do not move
#define TIMEOUT_FIRST  60000   // TEMPOFX may need up to a minute to wake up
#define TIMEOUT_LIVE   15000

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
   if(!moved && !anyNew && !history && !heartbeat)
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
   body += "}";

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
      g_connected = false;
      g_failCount++;
      int wait = MinI(60, 2 * g_failCount);   // back off: 2 s, 4 s, ... up to 60 s
      g_retryAt = TimeLocal() + wait;
      HandleError(code, resp, wait);
     }
   ShowStatus();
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
