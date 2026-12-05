//+------------------------------------------------------------------+
//|                                              TEMPOFX_Bridge.mq5   |
//|        TEMPOFX MT5 Bridge - sends account data to TEMPOFX         |
//|                                     https://tempofx.onrender.com  |
//+------------------------------------------------------------------+
//
// READ-ONLY: this Expert Advisor never opens, changes or closes trades.
// It only reads your account balance, equity, margin, open positions, pending orders and deal
// history, and sends them to your private TEMPOFX account over HTTPS.
//
// It never reads or sends your MT5 password. It identifies itself with
// the bridge key you create in TEMPOFX -> Connected accounts.
//
// One-time MT5 setting: Tools -> Options -> Expert Advisors ->
// tick "Allow WebRequest for listed URL" and add:
//    https://tempofx.onrender.com
//
#property copyright   "TEMPOFX"
#property link        "https://tempofx.onrender.com"
#property version     "1.10"
#property description "TEMPOFX Bridge (read-only)"
#property description "Sends balance, equity, margin, open positions, pending orders and closed trades to your TEMPOFX account."
#property description "Never opens, changes or closes trades. Never sends your password."

input string InpBridgeKey   = "";                             // TEMPOFX bridge key
input string InpServerUrl   = "https://tempofx.onrender.com"; // TEMPOFX address
input int    InpSyncSeconds = 60;                             // Sync every (seconds, min 15)

#define BRIDGE_VERSION  "1.1"
#define MAX_DEALS       300   // deals sent per request
#define MAX_ROUNDS      30    // requests per sync while catching up on history
#define TIMEOUT_MS      60000 // TEMPOFX may need up to a minute to wake up

long     g_cursor   = 0;      // broker-time seconds of the newest deal TEMPOFX already has
bool     g_busy     = false;
bool     g_first    = true;
bool     g_ready    = false;
string   g_status   = "Starting...";
string   g_url      = "";
datetime g_lastOk   = 0;
int      g_okCount  = 0;

//+------------------------------------------------------------------+
int OnInit()
  {
   g_url = InpServerUrl;
   StringTrimLeft(g_url);
   StringTrimRight(g_url);
   while(StringLen(g_url) > 0 && StringSubstr(g_url, StringLen(g_url) - 1, 1) == "/")
      g_url = StringSubstr(g_url, 0, StringLen(g_url) - 1);

   string key = InpBridgeKey;
   StringTrimLeft(key);
   StringTrimRight(key);
   if(StringLen(key) < 25 || StringSubstr(key, 0, 5) != "tfxb_")
     {
      g_status = "No bridge key yet. In TEMPOFX open Connected accounts, tap 'Create bridge key', copy it, then paste it here: right-click chart > Expert list > Properties > Inputs.";
      ShowStatus();
      Print("TEMPOFX Bridge: ", g_status);
      return(INIT_SUCCEEDED);
     }
   g_ready = true;
   g_status = "Connecting to TEMPOFX...";
   ShowStatus();
   EventSetTimer(5);          // first sync a few seconds after start
   return(INIT_SUCCEEDED);
  }

//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }

//+------------------------------------------------------------------+
void OnTick()
  {
   // Nothing here on purpose: the bridge never trades.
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   if(!g_ready)
      return;
   if(g_first)
     {
      g_first = false;
      EventKillTimer();
      int secs = InpSyncSeconds;
      if(secs < 15)
         secs = 15;
      EventSetTimer(secs);
     }
   Sync();
  }

//+------------------------------------------------------------------+
//| One sync: send account + positions, then any new deals in pages  |
//+------------------------------------------------------------------+
void Sync()
  {
   if(g_busy)
      return;
   g_busy = true;
   bool more = true;
   int rounds = 0;
   while(more && rounds < MAX_ROUNDS && !IsStopped())
     {
      long lastTime = 0;
      string deals = DealsJson(g_cursor, more, lastTime);
      string body = "{" + AccountJson()
                    + ",\"positions\":" + PositionsJson()
                    + ",\"orders\":" + OrdersJson()
                    + ",\"deals\":" + deals
                    + ",\"more\":" + (more ? "true" : "false") + "}";
      string resp = "";
      int code = Post(body, resp);
      if(code != 200)
        {
         HandleError(code, resp);
         break;
        }
      long cur = JsonLong(resp, "cursor");
      if(cur > g_cursor)
         g_cursor = cur;
      else
         if(more && lastTime > g_cursor)
            g_cursor = lastTime;
      g_lastOk = TimeLocal();
      g_okCount++;
      g_status = "Connected. Last sync " + TimeToString(g_lastOk, TIME_DATE | TIME_SECONDS) + " (computer time)";
      rounds++;
     }
   ShowStatus();
   g_busy = false;
  }

//+------------------------------------------------------------------+
int Post(const string body, string &resp)
  {
   char data[];
   char result[];
   string resultHeaders;
   int len = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0)
      ArrayResize(data, len - 1);   // drop the closing zero
   string key = InpBridgeKey;
   StringTrimLeft(key);
   StringTrimRight(key);
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + key + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", g_url + "/api/bridge/sync", headers, TIMEOUT_MS, data, result, resultHeaders);
   if(code == -1)
     {
      resp = "";
      return(-GetLastError());
     }
   resp = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   return(code);
  }

//+------------------------------------------------------------------+
void HandleError(const int code, const string resp)
  {
   if(code == -4014)
      g_status = "MT5 is blocking the connection. Fix: Tools > Options > Expert Advisors > tick 'Allow WebRequest for listed URL' and add " + g_url;
   else
      if(code < 0)
         g_status = "Cannot reach TEMPOFX (MT5 error " + IntegerToString(-code) + "). Check your internet. Retrying automatically.";
      else
         if(code == 401)
            g_status = "Bridge key not recognised. Create a new key in TEMPOFX > Connected accounts and paste it into this EA's inputs.";
         else
           {
            string msg = JsonString(resp, "error");
            if(msg == "")
               msg = "HTTP " + IntegerToString(code) + ". Retrying automatically.";
            g_status = "TEMPOFX did not accept the sync: " + msg;
           }
   Print("TEMPOFX Bridge: ", g_status);
  }

//+------------------------------------------------------------------+
void ShowStatus()
  {
   Comment("TEMPOFX Bridge v", BRIDGE_VERSION, " (read-only, never trades)\n",
           "Account #", IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)), "  ", AccountInfoString(ACCOUNT_SERVER), "\n",
           g_status);
  }

//+------------------------------------------------------------------+
//| JSON building                                                    |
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

int SymDigits(const string symbol)
  {
   if(symbol == "")
      return(5);
   long d = SymbolInfoInteger(symbol, SYMBOL_DIGITS);
   if(d <= 0)
      return(5);
   return((int)d);
  }

string AccountJson()
  {
   long mode = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   string tm = (mode == ACCOUNT_TRADE_MODE_REAL) ? "real" : "demo";
   long off = (long)TimeTradeServer() - (long)TimeGMT();
   off = (long)MathRound(off / 900.0) * 900;    // broker time zone, to the nearest 15 minutes
   string j = Q("version", BRIDGE_VERSION);
   j += "," + Q("login", IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)));
   j += "," + Q("server", AccountInfoString(ACCOUNT_SERVER));
   j += "," + Q("company", AccountInfoString(ACCOUNT_COMPANY));
   j += "," + Q("currency", AccountInfoString(ACCOUNT_CURRENCY));
   j += "," + Q("trade_mode", tm);
   j += "," + I("leverage", AccountInfoInteger(ACCOUNT_LEVERAGE));
   j += "," + N("balance", AccountInfoDouble(ACCOUNT_BALANCE), 2);
   j += "," + N("equity", AccountInfoDouble(ACCOUNT_EQUITY), 2);
   j += "," + N("margin", AccountInfoDouble(ACCOUNT_MARGIN), 2);
   j += "," + N("margin_free", AccountInfoDouble(ACCOUNT_MARGIN_FREE), 2);
   j += "," + N("margin_level", AccountInfoDouble(ACCOUNT_MARGIN_LEVEL), 2);
   j += "," + I("gmt_offset", off);
   j += "," + I("server_time", (long)TimeTradeServer());
   return(j);
  }

string PositionsJson()
  {
   string j = "[";
   int total = PositionsTotal();
   int count = 0;
   for(int i = 0; i < total && count < 500; i++)
     {
      ulong ticket = PositionGetTicket(i);   // also selects the position
      if(ticket == 0)
         continue;
      string sym = PositionGetString(POSITION_SYMBOL);
      int dg = SymDigits(sym);
      long type = PositionGetInteger(POSITION_TYPE);
      if(count > 0)
         j += ",";
      j += "{" + Q("ticket", IntegerToString((long)ticket));
      j += "," + Q("symbol", sym);
      j += "," + Q("side", (type == POSITION_TYPE_BUY) ? "BUY" : "SELL");
      j += "," + N("volume", PositionGetDouble(POSITION_VOLUME), 2);
      j += "," + N("price_open", PositionGetDouble(POSITION_PRICE_OPEN), dg);
      j += "," + N("sl", PositionGetDouble(POSITION_SL), dg);
      j += "," + N("tp", PositionGetDouble(POSITION_TP), dg);
      j += "," + N("price_current", PositionGetDouble(POSITION_PRICE_CURRENT), dg);
      j += "," + N("swap", PositionGetDouble(POSITION_SWAP), 2);
      j += "," + N("profit", PositionGetDouble(POSITION_PROFIT), 2);
      j += "," + I("time", (long)PositionGetInteger(POSITION_TIME));
      j += "," + Q("magic", IntegerToString(PositionGetInteger(POSITION_MAGIC)));
      j += "," + Q("comment", PositionGetString(POSITION_COMMENT));
      j += "}";
      count++;
     }
   return(j + "]");
  }

// Pending orders (limit and stop orders waiting in MT5). Read only: nothing is ever placed, changed or cancelled.
string OrdersJson()
  {
   string j = "[";
   int total = OrdersTotal();
   int count = 0;
   for(int i = 0; i < total && count < 200; i++)
     {
      ulong ticket = OrderGetTicket(i);      // also selects the order
      if(ticket == 0)
         continue;
      string sym = OrderGetString(ORDER_SYMBOL);
      int dg = SymDigits(sym);
      long type = OrderGetInteger(ORDER_TYPE);
      string t = "";
      if(type == ORDER_TYPE_BUY_LIMIT) t = "BUY LIMIT";
      else if(type == ORDER_TYPE_SELL_LIMIT) t = "SELL LIMIT";
      else if(type == ORDER_TYPE_BUY_STOP) t = "BUY STOP";
      else if(type == ORDER_TYPE_SELL_STOP) t = "SELL STOP";
      else if(type == ORDER_TYPE_BUY_STOP_LIMIT) t = "BUY STOP LIMIT";
      else if(type == ORDER_TYPE_SELL_STOP_LIMIT) t = "SELL STOP LIMIT";
      else continue;                         // market orders being filled are not pending orders
      if(count > 0)
         j += ",";
      j += "{" + Q("ticket", IntegerToString((long)ticket));
      j += "," + Q("symbol", sym);
      j += "," + Q("type", t);
      j += "," + N("volume", OrderGetDouble(ORDER_VOLUME_CURRENT), 2);
      j += "," + N("price_open", OrderGetDouble(ORDER_PRICE_OPEN), dg);
      j += "," + N("sl", OrderGetDouble(ORDER_SL), dg);
      j += "," + N("tp", OrderGetDouble(ORDER_TP), dg);
      j += "," + N("price_current", OrderGetDouble(ORDER_PRICE_CURRENT), dg);
      j += "," + I("time", (long)OrderGetInteger(ORDER_TIME_SETUP));
      j += "," + I("expires", (long)OrderGetInteger(ORDER_TIME_EXPIRATION));
      j += "," + Q("magic", IntegerToString(OrderGetInteger(ORDER_MAGIC)));
      j += "," + Q("comment", OrderGetString(ORDER_COMMENT));
      j += "}";
      count++;
     }
   return(j + "]");
  }

// Deals from 'from' (broker time) onwards, oldest first, at most MAX_DEALS.
string DealsJson(const long from, bool &more, long &lastTime)
  {
   more = false;
   lastTime = from;
   if(!HistorySelect((datetime)from, TimeTradeServer() + 86400))
      return("[]");
   int total = HistoryDealsTotal();
   string j = "[";
   int count = 0;
   for(int i = 0; i < total; i++)
     {
      ulong t = HistoryDealGetTicket(i);
      if(t == 0)
         continue;
      if(count >= MAX_DEALS)
        {
         more = true;
         break;
        }
      long tm = (long)HistoryDealGetInteger(t, DEAL_TIME);
      string sym = HistoryDealGetString(t, DEAL_SYMBOL);
      int dg = SymDigits(sym);
      if(count > 0)
         j += ",";
      j += "{" + Q("ticket", IntegerToString((long)t));
      j += "," + Q("order", IntegerToString(HistoryDealGetInteger(t, DEAL_ORDER)));
      j += "," + Q("position", IntegerToString(HistoryDealGetInteger(t, DEAL_POSITION_ID)));
      j += "," + I("time", tm);
      j += "," + I("time_msc", HistoryDealGetInteger(t, DEAL_TIME_MSC));
      j += "," + I("type", HistoryDealGetInteger(t, DEAL_TYPE));
      j += "," + I("entry", HistoryDealGetInteger(t, DEAL_ENTRY));
      j += "," + I("reason", HistoryDealGetInteger(t, DEAL_REASON));
      j += "," + Q("symbol", sym);
      j += "," + N("volume", HistoryDealGetDouble(t, DEAL_VOLUME), 2);
      j += "," + N("price", HistoryDealGetDouble(t, DEAL_PRICE), dg);
      j += "," + N("sl", HistoryDealGetDouble(t, DEAL_SL), dg);
      j += "," + N("tp", HistoryDealGetDouble(t, DEAL_TP), dg);
      j += "," + N("commission", HistoryDealGetDouble(t, DEAL_COMMISSION), 2);
      j += "," + N("swap", HistoryDealGetDouble(t, DEAL_SWAP), 2);
      j += "," + N("fee", HistoryDealGetDouble(t, DEAL_FEE), 2);
      j += "," + N("profit", HistoryDealGetDouble(t, DEAL_PROFIT), 2);
      j += "," + Q("magic", IntegerToString(HistoryDealGetInteger(t, DEAL_MAGIC)));
      j += "," + Q("comment", HistoryDealGetString(t, DEAL_COMMENT));
      j += "}";
      lastTime = tm;
      count++;
     }
   return(j + "]");
  }

//+------------------------------------------------------------------+
//| Tiny JSON readers for TEMPOFX replies                            |
//+------------------------------------------------------------------+
long JsonLong(const string s, const string key)
  {
   string k = "\"" + key + "\":";
   int p = StringFind(s, k);
   if(p < 0)
      return(-1);
   p += StringLen(k);
   string digits = "";
   int n = StringLen(s);
   for(int i = p; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(c >= '0' && c <= '9')
         digits += ShortToString(c);
      else
         if(c == ' ' && digits == "")
            continue;
         else
            break;
     }
   if(digits == "")
      return(-1);
   return(StringToInteger(digits));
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
//+------------------------------------------------------------------+
