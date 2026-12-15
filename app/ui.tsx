"use client";
// Shared client pieces: state hook, colors, equity chart.
import { useEffect, useRef, useState } from "react";

export type Curve = { t: number; eq: number }[];
export type Acct = {
  bal: number; halted: boolean; tradesToday: number; maxDD: number;
  pos: { side: string; entry: number; sl: number; lots: number; be: boolean } | null;
  trades: { tag: string; side: string; entry: number; exit: number; lots: number; pnl: number; openT: number; closeT: number; why: string }[];
  curve: Curve; price: number; lastBarT: number;
};
export type Engine = { key: string; name: string; window: string; verdict: string; rules: string[]; exit: string[] };
export type State = {
  ok: boolean; updated: number; error?: string;
  cfg: { startBal: number; maxTradesPerDay: number; slDist: number; trailDist: number; maxLot: number };
  engines: Engine[];
  accounts: Record<string, Acct>;
  mt5: { connected: boolean; events: Record<string, unknown>[] };
};

export const COLORS: Record<string, string> = {
  FVG: "var(--s1)", ORB: "var(--s2)", TREND: "var(--s3)",
};

export const fmt = (n: number, d = 2) =>
  n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export function useDashState() {
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const load = () =>
      fetch("/api/state").then((r) => r.json())
        .then((j) => (j.ok ? (setSt(j), setErr("")) : setErr(j.error)))
        .catch((e) => setErr(String(e)));
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);
  return { st, err };
}

export function acctStats(a: Acct, start: number) {
  const wins = a.trades.filter((t) => t.pnl > 0);
  const grossW = wins.reduce((s, t) => s + t.pnl, 0);
  const grossL = Math.abs(a.trades.filter((t) => t.pnl <= 0).reduce((s, t) => s + t.pnl, 0));
  return {
    ret: ((a.bal - start) / start) * 100,
    wr: a.trades.length ? (wins.length / a.trades.length) * 100 : 0,
    pf: grossL > 0 ? grossW / grossL : grossW > 0 ? Infinity : 0,
    avgWin: wins.length ? grossW / wins.length : 0,
    avgLoss: a.trades.length - wins.length ? grossL / (a.trades.length - wins.length) : 0,
  };
}

export function Chart({ series, height = 300 }: {
  series: { name: string; color: string; curve: Curve }[]; height?: number;
}) {
  const [tip, setTip] = useState<{ x: number; label: string; rows: [string, string, number][] } | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const W = 960, H = height, L = 46, R = 96, T = 12, B = 26;
  const nPts = Math.max(...series.map((s) => s.curve.length), 0);
  if (!nPts) return null;
  let lo = Infinity, hi = -Infinity;
  series.forEach((s) => s.curve.forEach((p) => { lo = Math.min(lo, p.eq); hi = Math.max(hi, p.eq); }));
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const X = (i: number) => L + ((W - L - R) * i) / (nPts - 1);
  const Y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const path = (c: Curve) =>
    c.map((p, i) => `${i ? "L" : "M"}${X((i * (nPts - 1)) / (c.length - 1)).toFixed(1)} ${Y(p.eq).toFixed(1)}`).join("");
  const yticks: number[] = [];
  const step = Math.max(Math.ceil((hi - lo) / 5), 1);
  for (let v = Math.ceil(lo / step) * step; v < hi; v += step) yticks.push(v);
  const refC = series[0].curve;
  const dates = [0, 0.5, 1].map((f) => {
    const i = Math.round((nPts - 1) * f);
    const j = Math.min(Math.round((i * (refC.length - 1)) / (nPts - 1)), refC.length - 1);
    return { i, d: new Date(refC[j].t * 1000).toISOString().slice(5, 10) };
  });
  // stagger end labels so they don't overlap
  const ends = series
    .map((s) => ({ name: s.name, color: s.color, y: Y(s.curve[s.curve.length - 1].eq), v: s.curve[s.curve.length - 1].eq }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;

  const onMove = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const mx = ((e.clientX - r.left) * W) / r.width;
    if (mx < L || mx > W - R) { setTip(null); return; }
    const i = Math.round(((mx - L) / (W - L - R)) * (nPts - 1));
    const j = Math.min(Math.round((i * (refC.length - 1)) / (nPts - 1)), refC.length - 1);
    setTip({
      x: X(i),
      label: new Date(refC[j].t * 1000).toISOString().slice(0, 16).replace("T", " "),
      rows: series.map((s) => {
        const k = Math.min(Math.round((i * (s.curve.length - 1)) / (nPts - 1)), s.curve.length - 1);
        return [s.name, s.color, s.curve[k].eq] as [string, string, number];
      }),
    });
  };

  return (
    <div style={{ position: "relative" }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Equity curves"
        onMouseMove={onMove} onMouseLeave={() => setTip(null)}>
        {yticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="var(--grid)" />
            <text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">${v}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={Y(50)} y2={Y(50)} stroke="var(--muted)" strokeDasharray="4 4" opacity="0.5" />
        {dates.map((d) => (
          <text key={d.i} x={X(d.i)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--muted)">{d.d}</text>
        ))}
        {series.map((s) => (
          <path key={s.name} d={path(s.curve)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
        ))}
        {ends.map((s) => (
          <text key={s.name} x={W - R + 6} y={s.y + 4} fontSize="11" fontWeight="600" fill={s.color}>
            {s.name} ${fmt(s.v, 0)}
          </text>
        ))}
        {tip && <line x1={tip.x} x2={tip.x} y1={T} y2={H - B} stroke="var(--muted)" opacity="0.6" />}
      </svg>
      {tip && (
        <div style={{
          position: "absolute", top: 18, left: tip.x > W / 2 ? undefined : "55%",
          right: tip.x > W / 2 ? "45%" : undefined,
          background: "var(--surface)", border: "1px solid var(--ring)", borderRadius: 6,
          padding: "8px 12px", fontSize: 12, pointerEvents: "none", zIndex: 5,
        }}>
          <div style={{ color: "var(--muted)", marginBottom: 4 }}>{tip.label} UTC</div>
          {tip.rows.map(([n, c, v]) => (
            <div key={n} style={{ display: "flex", gap: 10, justifyContent: "space-between" }}>
              <span style={{ color: c }}>● {n}</span><b>${fmt(v)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TradeTable({ trades, showAcct }: {
  trades: (Acct["trades"][number] & { acct?: string })[]; showAcct?: boolean;
}) {
  if (!trades.length) return <div className="empty">No closed trades yet.</div>;
  return (
    <table>
      <thead>
        <tr>
          <th>Closed (UTC)</th>{showAcct && <th>Strategy</th>}<th>Side</th><th>Lots</th>
          <th>Entry</th><th>Exit</th><th>P/L</th><th>Exit via</th>
        </tr>
      </thead>
      <tbody>
        {trades.map((t, i) => (
          <tr key={i}>
            <td>{new Date(t.closeT * 1000).toISOString().slice(0, 16).replace("T", " ")}</td>
            {showAcct && <td style={{ color: COLORS[t.acct ?? t.tag] }}>{t.acct ?? t.tag}</td>}
            <td>{t.side === "L" ? "Long" : "Short"}</td>
            <td>{t.lots}</td>
            <td>${fmt(t.entry)}</td>
            <td>${fmt(t.exit)}</td>
            <td className={t.pnl >= 0 ? "pos" : "neg"}>{t.pnl >= 0 ? "+" : "−"}${fmt(Math.abs(t.pnl))}</td>
            <td>{{ sl: "stop loss", trail: "trail stop", dd_halt: "DD halt", daily_stop: "daily stop" }[t.why] ?? t.why}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
