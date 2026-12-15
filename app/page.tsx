"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { COLORS, fmt } from "./ui";

type Snap = {
  account: string; strategy?: string; symbol?: string;
  balance?: number; equity?: number; halted?: boolean; received: number;
  pos?: { side: string; lots: number; entry: number; sl: number; profit: number } | null;
  deals?: { time: number; lots: number; price: number; profit: number }[];
};

export default function RealAccounts() {
  const [state, setState] = useState<{ connected: boolean; accounts: Snap[] } | null>(null);
  useEffect(() => {
    const load = () => fetch("/api/mt5").then((r) => r.json()).then(setState).catch(() => {});
    load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, []);

  if (!state) return <div className="wrap"><div className="empty">Loading…</div></div>;

  return (
    <div className="wrap">
      <h1>Real MT5 accounts</h1>
      <div className="meta">
        One demo account per strategy · EAs report every 60s and instantly on each trade ·
        page refreshes every 15s ·{" "}
        <Link href="/overview">Paper accounts &amp; backtests →</Link>
      </div>

      {!state.connected ? (
        <div className="card">
          <div className="empty">
            No EA reporting yet. Attach the EAs to your demo accounts — setup steps in the{" "}
            <a href="https://github.com/J3-84Ya-Work/gold-dashboard#readme" target="_blank">
              repo README
            </a>. First snapshot appears here within 60 seconds of an EA starting.
          </div>
        </div>
      ) : (
        <div className="grid2">
          {state.accounts.map((a) => {
            const dayProfit = (a.deals ?? [])
              .filter((d) => new Date(d.time * 1000).toDateString() === new Date().toDateString())
              .reduce((s, d) => s + d.profit, 0);
            const stale = Date.now() - a.received > 150_000;
            const color = COLORS[a.strategy ?? ""] ?? "var(--ink-2)";
            return (
              <div className="card" key={a.account}>
                <h2>
                  <i style={{ background: color }} />
                  {a.strategy ?? "?"} · #{a.account}
                  {a.halted && <span className="badge loser">halted</span>}
                  {stale && <span className="badge mixed">stale — check terminal</span>}
                </h2>
                <div className="sub">
                  {a.symbol} · last report {new Date(a.received).toLocaleTimeString()}
                </div>
                <div className="bal">
                  ${fmt(a.balance ?? 0)}
                  <small className={dayProfit >= 0 ? "pos" : "neg"}>
                    today {dayProfit >= 0 ? "+" : "−"}${fmt(Math.abs(dayProfit))}
                  </small>
                </div>
                <div className="kv"><span>Equity</span><span>${fmt(a.equity ?? 0)}</span></div>
                {a.pos ? (
                  <div className="openpos">
                    <b>{a.pos.side === "L" ? "LONG" : "SHORT"}</b> {a.pos.lots} lot @ ${fmt(a.pos.entry)} ·
                    SL ${fmt(a.pos.sl)} ·
                    <span className={a.pos.profit >= 0 ? "pos" : "neg"}>
                      {" "}{a.pos.profit >= 0 ? "+" : "−"}${fmt(Math.abs(a.pos.profit))}
                    </span>
                  </div>
                ) : (
                  <div className="openpos" style={{ borderLeftColor: "var(--grid)", color: "var(--muted)" }}>
                    Flat
                  </div>
                )}
                {(a.deals ?? []).length > 0 && (
                  <div className="tblwrap" style={{ marginTop: 12 }}>
                    <table>
                      <thead><tr><th>Closed</th><th>Lots</th><th>Price</th><th>P/L</th></tr></thead>
                      <tbody>
                        {(a.deals ?? []).slice(0, 10).map((d, i) => (
                          <tr key={i}>
                            <td>{new Date(d.time * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                            <td>{d.lots}</td>
                            <td>${fmt(d.price)}</td>
                            <td className={d.profit >= 0 ? "pos" : "neg"}>
                              {d.profit >= 0 ? "+" : "−"}${fmt(Math.abs(d.profit))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="warn">
        Snapshots live in server memory — if Vercel recycles the instance the cards refill on the
        next EA heartbeat (≤60s). Your MT5 terminals keep full history regardless. “Stale” badge =
        no report for 2.5 minutes: terminal off, chart closed, or WebRequest URL not allowed.
      </div>
    </div>
  );
}
