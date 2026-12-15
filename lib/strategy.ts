// Paper-trading engines — three strategies, each on its own $50 account.
// Stateless: every request replays Yahoo's 60-day 15m GC=F window.
// Money rules identical across engines: $2.50 SL, no fixed TP — breakeven at
// +1R then $2 trailing stop, lots 0.01-0.03 risk-scaled, max 2 trades/day,
// 10% daily stop, 40% DD halt.
//
// A fourth engine (scalper straddle / rolling-range breakout, tight $2
// fixed target) was tried and dropped — four variants (symmetric wick-touch,
// tightened SL, trend-filtered, close-confirmed rolling range) all lost on
// the 60-day backtest, hitting the 40% drawdown halt every time. The
// working engines below all share bigger structural confirmation and
// asymmetric 2:1 reward; a tight scalp target on gold M15 sits inside
// normal noise. See git history if revisiting.

export const CFG = {
  startBal: 50,
  riskPct: 0.05,
  minLot: 0.01,
  maxLot: 0.03,
  slDist: 2.5,
  beAtR: 1.0,
  trailDist: 2.0,
  maxTradesPerDay: 2,
  dailyLossPct: 0.10,
  totalDDPct: 0.40,
  spread: 0.35,
  ozPerLot: 100,
};

export type EngineKey = "ORB" | "FVG" | "TREND";

const STANDARD_EXIT = [
  "Stop loss $2.50 from entry (≈5% of $50 on 0.01 lot)",
  "No fixed TP — at +$2.50 stop moves to breakeven, then trails $2.00 behind best price",
  "10% daily loss stop · 40% total drawdown halt",
];

export const ENGINES: {
  key: EngineKey; name: string; window: string; verdict: "winner" | "mixed" | "loser";
  rules: string[]; exit: string[]; ea: string;
}[] = [
  { key: "ORB", name: "NY Open-Range Breakout", window: "13–17 UTC", verdict: "winner",
    ea: "GoldORB_EA.mq5",
    rules: [
      "Build pre-NY range from 10–13 UTC highs/lows",
      "15m candle CLOSES beyond range high → long (below low → short)",
      "One breakout per direction per day",
      "Trades 13–17 UTC only",
    ],
    exit: STANDARD_EXIT},
  { key: "FVG", name: "FVG Kill Zone", window: "14–15 UTC", verdict: "winner",
    ea: "GoldFVG_EA.mq5",
    rules: [
      "H1 trend filter: EMA50 vs EMA200 (only trade with trend)",
      "NY AM kill zone only (14–15 UTC = 10–11 EST, ICT Silver Bullet window)",
      "Price retraces into a fair value gap (3-candle imbalance) from the last 8 bars",
      "Enter in trend direction at the gap",
    ],
    exit: STANDARD_EXIT},
  { key: "TREND", name: "Trend Pullback", window: "7–17 UTC", verdict: "mixed",
    ea: "GoldTrend_EA.mq5",
    rules: [
      "H1 EMA50 above EMA200 = uptrend (mirror for short)",
      "Price pulls back to touch M15 EMA20, next candle closes back through it",
      "RSI confirms: 50–70 for longs, 30–50 for shorts",
      "Backtest: lost on 60-day M15, made +25.8% on 2.4-year H1 — long-horizon engine",
    ],
    exit: STANDARD_EXIT},
];

export type Candle = { t: number; o: number; h: number; l: number; c: number };
export type Trade = {
  tag: string; side: "L" | "S"; entry: number; exit: number;
  lots: number; pnl: number; openT: number; closeT: number; why: string;
};

export async function fetchCandles(): Promise<Candle[]> {
  const url =
    "https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=15m&range=60d";
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    next: { revalidate: 60 },
  });
  if (!res.ok) throw new Error(`yahoo ${res.status}`);
  const j = await res.json();
  const r = j.chart.result[0];
  const q = r.indicators.quote[0];
  const out: Candle[] = [];
  for (let i = 0; i < r.timestamp.length; i++) {
    if (q.open[i] == null || q.close[i] == null) continue;
    out.push({ t: r.timestamp[i], o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] });
  }
  return out;
}

const hourUTC = (t: number) => new Date(t * 1000).getUTCHours();
const dayUTC = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

// ---------- indicators, precomputed once per request ----------
export type Ind = {
  atr: number[]; rsi: number[]; ema20: number[];
  h1up: boolean[]; h1dn: boolean[];
};

export function computeInd(cs: Candle[]): Ind {
  const n = cs.length;
  const atr = new Array(n).fill(0), rsi = new Array(n).fill(50),
    ema20 = new Array(n).fill(0);
  // ATR (Wilder) + EMA20
  let a = cs[0].h - cs[0].l, e = cs[0].c;
  let up = 0, dn = 0;
  const k20 = 2 / 21;
  for (let i = 1; i < n; i++) {
    const tr = Math.max(cs[i].h - cs[i].l, Math.abs(cs[i].h - cs[i - 1].c), Math.abs(cs[i].l - cs[i - 1].c));
    a = a + (tr - a) / 14; atr[i] = a;
    e = cs[i].c * k20 + e * (1 - k20); ema20[i] = e;
    const d = cs[i].c - cs[i - 1].c;
    up = up + ((d > 0 ? d : 0) - up) / 14;
    dn = dn + ((d < 0 ? -d : 0) - dn) / 14;
    rsi[i] = dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
  }
  // H1 EMA50/200 from every 4th close, mapped back per bar
  const h1c: number[] = [];
  const h1idx: number[] = new Array(n).fill(-1);
  for (let i = 3; i < n; i += 4) { h1c.push(cs[i].c); for (let k = i; k < Math.min(i + 4, n); k++) h1idx[k] = h1c.length - 1; }
  const emaArr = (nn: number) => {
    const kk = 2 / (nn + 1), out: number[] = []; let ee = h1c[0] ?? 0;
    for (const c of h1c) { ee = c * kk + ee * (1 - kk); out.push(ee); }
    return out;
  };
  const f = emaArr(50), s = emaArr(200);
  const h1up = new Array(n).fill(false), h1dn = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const j = h1idx[i];
    if (j >= 200) { h1up[i] = f[j] > s[j]; h1dn[i] = f[j] < s[j]; }
  }
  return { atr, rsi, ema20, h1up, h1dn };
}

function dayRange(cs: Candle[], i: number, h0: number, h1: number) {
  const d = dayUTC(cs[i].t);
  let hi = -Infinity, lo = Infinity;
  for (let k = i; k >= 0 && dayUTC(cs[k].t) === d; k--) {
    const h = hourUTC(cs[k].t);
    if (h >= h0 && h < h1) { hi = Math.max(hi, cs[k].h); lo = Math.min(lo, cs[k].l); }
  }
  return hi > -Infinity ? { hi, lo } : null;
}

type Signal = { side: "L" | "S" } | null;
type DayState = Set<string>;

function signal(engine: EngineKey, cs: Candle[], ind: Ind, i: number, st: DayState): Signal {
  const p = cs[i - 1], pi = i - 1;
  const h = hourUTC(p.t), d = dayUTC(p.t);

  switch (engine) {
    case "FVG": {
      if (h < 14 || h >= 15) return null;
      for (let k = 1; k <= 8; k++) {
        const A = cs[i - k], C = cs[i - k - 2];
        if (!A || !C) break;
        if (ind.h1up[pi] && A.l > C.h && p.c >= C.h && p.c <= A.l) return { side: "L" };
        if (ind.h1dn[pi] && A.h < C.l && p.c >= A.h && p.c <= C.l) return { side: "S" };
      }
      return null;
    }
    case "ORB": {
      if (h < 13 || h >= 17) return null;
      const r = dayRange(cs, pi, 10, 13);
      if (!r) return null;
      if (p.c > r.hi && !st.has(d + "L")) { st.add(d + "L"); return { side: "L" }; }
      if (p.c < r.lo && !st.has(d + "S")) { st.add(d + "S"); return { side: "S" }; }
      return null;
    }
    case "TREND": {
      if (h < 7 || h >= 17) return null;
      const p2 = cs[i - 2];
      if (!p2 || !ind.ema20[i - 2]) return null;
      if (ind.h1up[pi] && p2.l <= ind.ema20[i - 2] && p.c > ind.ema20[pi] &&
          ind.rsi[pi] > 50 && ind.rsi[pi] < 70) return { side: "L" };
      if (ind.h1dn[pi] && p2.h >= ind.ema20[i - 2] && p.c < ind.ema20[pi] &&
          ind.rsi[pi] < 50 && ind.rsi[pi] > 30) return { side: "S" };
      return null;
    }
  }
}

export function simulate(cs: Candle[], ind: Ind, engine: EngineKey) {
  let bal = CFG.startBal, peak = CFG.startBal;
  let pos: {
    side: "L" | "S"; entry: number; sl: number; lots: number;
    be: boolean; best: number; openT: number;
  } | null = null;
  const trades: Trade[] = [];
  const curve: { t: number; eq: number }[] = [];
  let halted = false, day = "", dayStartBal = bal, dayStopped = false, tradesToday = 0;
  const st: DayState = new Set();

  const equity = (price: number) =>
    pos ? bal + (price - pos.entry) * (pos.side === "L" ? 1 : -1) * pos.lots * CFG.ozPerLot : bal;

  const close = (price: number, t: number, why: string) => {
    if (!pos) return;
    const raw = (price - pos.entry) * (pos.side === "L" ? 1 : -1) - CFG.spread;
    const pnl = raw * pos.lots * CFG.ozPerLot;
    bal += pnl;
    trades.push({ tag: engine, side: pos.side, entry: pos.entry, exit: price,
      lots: pos.lots, pnl: Math.round(pnl * 100) / 100, openT: pos.openT, closeT: t, why });
    pos = null;
  };

  for (let i = 210; i < cs.length; i++) {
    const bar = cs[i];
    const d = dayUTC(bar.t);
    if (d !== day) { day = d; dayStartBal = bal; dayStopped = false; tradesToday = 0; }

    if (pos) {
      if (pos.side === "L") {
        if (bar.l <= pos.sl) close(pos.sl, bar.t, pos.be ? "trail" : "sl");
        else {
          pos.best = Math.max(pos.best, bar.h);
          if (!pos.be && bar.c - pos.entry >= CFG.slDist * CFG.beAtR) { pos.sl = Math.max(pos.sl, pos.entry); pos.be = true; }
          if (pos.be) pos.sl = Math.max(pos.sl, pos.best - CFG.trailDist);
        }
      } else {
        if (bar.h >= pos.sl) close(pos.sl, bar.t, pos.be ? "trail" : "sl");
        else {
          pos.best = Math.min(pos.best, bar.l);
          if (!pos.be && pos.entry - bar.c >= CFG.slDist * CFG.beAtR) { pos.sl = Math.min(pos.sl, pos.entry); pos.be = true; }
          if (pos.be) pos.sl = Math.min(pos.sl, pos.best + CFG.trailDist);
        }
      }
    }

    const eq = equity(bar.c);
    peak = Math.max(peak, eq);
    if (!halted && (peak - eq) / peak >= CFG.totalDDPct) { halted = true; close(bar.c, bar.t, "dd_halt"); }
    if (!halted && !dayStopped && (dayStartBal - eq) / dayStartBal >= CFG.dailyLossPct) {
      dayStopped = true; close(bar.c, bar.t, "daily_stop");
    }
    curve.push({ t: bar.t, eq: Math.round(eq * 100) / 100 });

    if (halted || dayStopped || pos || tradesToday >= CFG.maxTradesPerDay) continue;
    const sig = signal(engine, cs, ind, i, st);
    if (!sig) continue;
    const entry = bar.o;
    const sl = sig.side === "L" ? entry - CFG.slDist : entry + CFG.slDist;
    let lots = (bal * CFG.riskPct) / (CFG.slDist * CFG.ozPerLot);
    lots = Math.min(CFG.maxLot, Math.max(CFG.minLot, Math.floor(lots * 100) / 100));
    pos = { side: sig.side, entry, sl, lots, be: false, best: entry, openT: bar.t };
    tradesToday++;
  }

  // max drawdown over the run
  let pk = -Infinity, maxDD = 0;
  for (const p of curve) { pk = Math.max(pk, p.eq); maxDD = Math.max(maxDD, (pk - p.eq) / pk); }

  return { bal: Math.round(bal * 100) / 100, pos, trades, curve, halted, tradesToday,
    maxDD: Math.round(maxDD * 1000) / 10,
    price: cs[cs.length - 1].c, lastBarT: cs[cs.length - 1].t };
}

export function thinCurve(curve: { t: number; eq: number }[], target = 400) {
  if (curve.length <= target) return curve;
  const step = Math.ceil(curve.length / target);
  const out = curve.filter((_, i) => i % step === 0);
  if (out[out.length - 1] !== curve[curve.length - 1]) out.push(curve[curve.length - 1]);
  return out;
}
