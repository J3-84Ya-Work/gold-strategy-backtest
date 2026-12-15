//+------------------------------------------------------------------+
//|                                                  GoldTrend_EA.mq5 |
//|  Trend pullback — the long-horizon engine (+25.8% on 2.4y H1).    |
//|  H1 EMA50/200 trend, M15 EMA20 pullback re-close, RSI confirm.    |
//|  Money rules: $2.50 SL, breakeven at +1R, $2 trailing stop,       |
//|  lots 0.01-0.03 risk-scaled, max 2 trades/day, 10% daily stop,    |
//|  40% drawdown halt. Reports every trade to the dashboard.         |
//+------------------------------------------------------------------+
#property copyright "Jatin"
#property version   "1.00"
#property strict
#include <Trade/Trade.mqh>

//--- dashboard reporting
input string InpReportURL   = "https://gold-dashboard-taupe.vercel.app/api/mt5";
input string InpStrategyTag = "TREND";
//--- time: broker server hours ahead of UTC (GMT+3 broker = 3)
input int    InpGmtOffset   = 3;
//--- money rules (match dashboard paper accounts)
input double InpSlDist        = 2.5;   // SL distance in $ price
input double InpTrailDist     = 2.0;   // trail behind best price after BE
input double InpRiskPct       = 5.0;   // % balance risked per trade
input double InpMinLot        = 0.01;
input double InpMaxLot        = 0.03;
input int    InpMaxTradesDay  = 2;
input double InpDailyLossPct  = 10.0;  // stop for day
input double InpTotalDDPct    = 40.0;  // halt EA
input double InpMaxSpreadPts  = 350;
//--- strategy windows (UTC hours)
input int    InpStartUTC = 7;
input int    InpEndUTC   = 17;

input long   InpMagic = 20260803;
int hEmaFast, hEmaSlow, hEma20, hRsi;

CTrade   trade;
double   dayStartBal = 0, peakEq = 0, posBest = 0;
int      dayCached = -1, tradesToday = 0;
bool     halted = false, posBe = false;
datetime lastBar = 0;

//+------------------------------------------------------------------+
int OnInit()
{
   trade.SetExpertMagicNumber(InpMagic);
   trade.SetDeviationInPoints(30);
   hEmaFast = iMA(_Symbol, PERIOD_H1, 50,  0, MODE_EMA, PRICE_CLOSE);
   hEmaSlow = iMA(_Symbol, PERIOD_H1, 200, 0, MODE_EMA, PRICE_CLOSE);
   hEma20   = iMA(_Symbol, PERIOD_M15, 20, 0, MODE_EMA, PRICE_CLOSE);
   hRsi     = iRSI(_Symbol, PERIOD_M15, 14, PRICE_CLOSE);
   if(hEmaFast == INVALID_HANDLE || hEmaSlow == INVALID_HANDLE ||
      hEma20 == INVALID_HANDLE || hRsi == INVALID_HANDLE) return INIT_FAILED;
   peakEq = AccountInfoDouble(ACCOUNT_EQUITY);
   ResetDay();
   EventSetTimer(60);          // dashboard heartbeat every 60s
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   IndicatorRelease(hEmaFast); IndicatorRelease(hEmaSlow);
   IndicatorRelease(hEma20);   IndicatorRelease(hRsi);
}

void OnTimer() { SendSnapshot(); }

int UtcHour(datetime t)
{
   MqlDateTime dt; TimeToStruct(t, dt);
   int h = dt.hour - InpGmtOffset;
   return (h % 24 + 24) % 24;
}

void ResetDay()
{
   dayStartBal = AccountInfoDouble(ACCOUNT_BALANCE);
   tradesToday = 0;
   MqlDateTime dt; TimeToStruct(TimeCurrent(), dt);
   dayCached = dt.day_of_year;
}

bool NewBarM15()
{
   datetime t = iTime(_Symbol, PERIOD_M15, 0);
   if(t == lastBar) return false;
   lastBar = t; return true;
}

bool HasPos()
{
   for(int i = PositionsTotal()-1; i >= 0; i--)
   {
      ulong tk = PositionGetTicket(i);
      if(tk && PositionGetInteger(POSITION_MAGIC) == InpMagic &&
         PositionGetString(POSITION_SYMBOL) == _Symbol) return true;
   }
   return false;
}

void CloseOurs(const string why)
{
   for(int i = PositionsTotal()-1; i >= 0; i--)
   {
      ulong tk = PositionGetTicket(i);
      if(tk && PositionGetInteger(POSITION_MAGIC) == InpMagic &&
         PositionGetString(POSITION_SYMBOL) == _Symbol)
         if(!trade.PositionClose(tk))
            PrintFormat("Close failed %d: %s", trade.ResultRetcode(), trade.ResultRetcodeDescription());
         else Print("Closed: ", why);
   }
}

double CalcLots()
{
   double lots = AccountInfoDouble(ACCOUNT_BALANCE) * InpRiskPct / 100.0 / (InpSlDist * 100.0);
   lots = MathFloor(lots / 0.01) * 0.01;
   return MathMin(InpMaxLot, MathMax(InpMinLot, lots));
}

bool GuardsOk()
{
   double eq = AccountInfoDouble(ACCOUNT_EQUITY);
   if(eq > peakEq) peakEq = eq;
   if(!halted && peakEq > 0 && (peakEq - eq) / peakEq * 100.0 >= InpTotalDDPct)
   {
      halted = true; CloseOurs("40% drawdown halt"); Print("EA HALTED");
   }
   if(halted) return false;
   if(dayStartBal > 0 && (dayStartBal - eq) / dayStartBal * 100.0 >= InpDailyLossPct)
   {
      if(HasPos()) CloseOurs("daily loss stop");
      return false;
   }
   return true;
}

//+------------------------------------------------------------------+
//| Breakeven at +1R (=$SL dist), then trail $TrailDist behind best. |
//+------------------------------------------------------------------+
void Manage()
{
   int digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   for(int i = PositionsTotal()-1; i >= 0; i--)
   {
      ulong tk = PositionGetTicket(i);
      if(!tk || PositionGetInteger(POSITION_MAGIC) != InpMagic ||
         PositionGetString(POSITION_SYMBOL) != _Symbol) continue;
      long   type  = PositionGetInteger(POSITION_TYPE);
      double open  = PositionGetDouble(POSITION_PRICE_OPEN);
      double sl    = PositionGetDouble(POSITION_SL);
      if(type == POSITION_TYPE_BUY)
      {
         double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
         if(bid > posBest) posBest = bid;
         double newSl = sl;
         if(!posBe && bid - open >= InpSlDist) { newSl = open; posBe = true; }
         if(posBe) newSl = MathMax(newSl, posBest - InpTrailDist);
         newSl = NormalizeDouble(newSl, digits);
         if(newSl > sl + _Point)
            if(!trade.PositionModify(tk, newSl, 0))
               PrintFormat("Modify failed %d", trade.ResultRetcode());
      }
      else
      {
         double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
         if(posBest == 0 || ask < posBest) posBest = ask;
         double newSl = sl;
         if(!posBe && open - ask >= InpSlDist) { newSl = open; posBe = true; }
         if(posBe) newSl = MathMin(newSl, posBest + InpTrailDist);
         newSl = NormalizeDouble(newSl, digits);
         if(newSl < sl - _Point)
            if(!trade.PositionModify(tk, newSl, 0))
               PrintFormat("Modify failed %d", trade.ResultRetcode());
      }
   }
}

void Open(bool isLong)
{
   if(SymbolInfoInteger(_Symbol, SYMBOL_SPREAD) > InpMaxSpreadPts) return;
   double lots = CalcLots();
   int digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   posBe = false;
   if(isLong)
   {
      double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      posBest = ask;
      if(trade.Buy(lots, _Symbol, 0, NormalizeDouble(ask - InpSlDist, digits), 0, InpStrategyTag))
         tradesToday++;
   }
   else
   {
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
      posBest = bid;
      if(trade.Sell(lots, _Symbol, 0, NormalizeDouble(bid + InpSlDist, digits), 0, InpStrategyTag))
         tradesToday++;
   }
}

//+------------------------------------------------------------------+
//| Entry: 7-17 UTC. H1 trend + M15 EMA20 pullback re-close + RSI.   |
//+------------------------------------------------------------------+
double Ind(int handle, int shift)
{
   double b[1];
   return CopyBuffer(handle, 0, shift, 1, b) == 1 ? b[0] : 0;
}

void TryEnter()
{
   datetime bt = iTime(_Symbol, PERIOD_M15, 1);
   int h = UtcHour(bt);
   if(h < InpStartUTC || h >= InpEndUTC) return;

   double f = Ind(hEmaFast, 1), sl0 = Ind(hEmaSlow, 1);
   double e1 = Ind(hEma20, 1), e2 = Ind(hEma20, 2);
   double rsi = Ind(hRsi, 1);
   if(f == 0 || sl0 == 0 || e1 == 0 || e2 == 0) return;

   double c1 = iClose(_Symbol, PERIOD_M15, 1);
   double l2 = iLow(_Symbol,  PERIOD_M15, 2);
   double h2 = iHigh(_Symbol, PERIOD_M15, 2);

   if(f > sl0 && l2 <= e2 && c1 > e1 && rsi > 50 && rsi < 70) { Open(true);  return; }
   if(f < sl0 && h2 >= e2 && c1 < e1 && rsi < 50 && rsi > 30) { Open(false); return; }
}

void OnTick()
{
   MqlDateTime dt; TimeToStruct(TimeCurrent(), dt);
   if(dt.day_of_year != dayCached) ResetDay();
   if(!GuardsOk()) return;
   Manage();
   if(!NewBarM15()) return;
   if(HasPos() || tradesToday >= InpMaxTradesDay) return;
   TryEnter();
}

//+------------------------------------------------------------------+
//| Instant snapshot on every fill (open or close).                  |
//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans,
                        const MqlTradeRequest &request,
                        const MqlTradeResult &result)
{
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD) SendSnapshot();
}

//+------------------------------------------------------------------+
//| Full account snapshot: balance, equity, open position, recent    |
//| closed deals. MT5 terminal stays source of truth — the dashboard |
//| just displays the latest snapshot it received.                   |
//+------------------------------------------------------------------+
void SendSnapshot()
{
   if(InpReportURL == "") return;

   string pos = "null";
   for(int i = PositionsTotal()-1; i >= 0; i--)
   {
      ulong tk = PositionGetTicket(i);
      if(tk && PositionGetInteger(POSITION_MAGIC) == InpMagic &&
         PositionGetString(POSITION_SYMBOL) == _Symbol)
      {
         pos = StringFormat(
            "{\"side\":\"%s\",\"lots\":%.2f,\"entry\":%.2f,\"sl\":%.2f,\"profit\":%.2f}",
            PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "L" : "S",
            PositionGetDouble(POSITION_VOLUME),
            PositionGetDouble(POSITION_PRICE_OPEN),
            PositionGetDouble(POSITION_SL),
            PositionGetDouble(POSITION_PROFIT));
         break;
      }
   }

   // last closed deals (7 days, our magic, max 30)
   string deals = "";
   int nDeals = 0;
   if(HistorySelect(TimeCurrent() - 7*86400, TimeCurrent()))
   {
      for(int i = HistoryDealsTotal()-1; i >= 0 && nDeals < 30; i--)
      {
         ulong dk = HistoryDealGetTicket(i);
         if(!dk || HistoryDealGetInteger(dk, DEAL_MAGIC) != InpMagic) continue;
         if(HistoryDealGetInteger(dk, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
         if(nDeals > 0) deals += ",";
         deals += StringFormat(
            "{\"time\":%d,\"lots\":%.2f,\"price\":%.2f,\"profit\":%.2f}",
            (int)HistoryDealGetInteger(dk, DEAL_TIME),
            HistoryDealGetDouble(dk, DEAL_VOLUME),
            HistoryDealGetDouble(dk, DEAL_PRICE),
            HistoryDealGetDouble(dk, DEAL_PROFIT));
         nDeals++;
      }
   }

   string body = StringFormat(
      "{\"account\":\"%d\",\"strategy\":\"%s\",\"symbol\":\"%s\","
      "\"balance\":%.2f,\"equity\":%.2f,\"halted\":%s,\"pos\":%s,\"deals\":[%s]}",
      (int)AccountInfoInteger(ACCOUNT_LOGIN), InpStrategyTag, _Symbol,
      AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY),
      halted ? "true" : "false", pos, deals);

   char post[], res[]; string rh;
   StringToCharArray(body, post, 0, StringLen(body));
   int r = WebRequest("POST", InpReportURL, "Content-Type: application/json\r\n",
                      5000, post, res, rh);
   if(r == -1) Print("Dashboard report failed: ", GetLastError(),
                     " (allow URL in Tools>Options>Expert Advisors)");
}
//+------------------------------------------------------------------+
