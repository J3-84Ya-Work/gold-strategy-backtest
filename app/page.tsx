"use client";
import Link from "next/link";
import { useDashState, acctStats, Chart, TradeTable, COLORS, fmt } from "../ui";

export default function Overview() {
  const { st, err } = useDashState();
  if (err) return <div className="wrap"><div className="err">Data feed error: {err}. Retrying every 60s.</div></div>;
  if (!st) return <div className="wrap"><div className="empty">Loading live data…</div></div>;

  const { accounts, engines, cfg, mt5 } = st;
  const price = accounts.FVG.price;
  const hour = new Date().getUTCHours();
  const active = (w: string) => {
    const m = w.match(/(\d+)–(\d+)/);
    return m ? hour >= +m[1] && hour < +m[2] : false;
  };
  const allTrades = engines
    .flatMap((e) => accounts[e.key].trades.map((t) => ({ ...t, acct: e.key })))
    .sort((a, b) => b.closeT - a.closeT).slice(0, 30);

  return (
    <div className="wrap">
      <div className="head">
        <h1>Gold Bot Live</h1>
        <span className="price">${fmt(price)}</span>
        <span className="meta">GC=F · updated {new Date(st.updated).toLocaleTimeString()}</span>
      </div>
      <div className="meta">
        Final three strategies · independent $50 paper accounts · same money rules:
        ${fmt(cfg.slDist)} SL, trail ${fmt(cfg.trailDist)} after breakeven, lots 0.01–{cfg.maxLot},
        max {cfg.maxTradesPerDay} trades/day · auto-refresh 60s ·{" "}
        <Link href="/accounts">Real accounts →</Link>
      </div>
      <div className="chips">
        {engines.map((e) => (
          <span key={e.key} className={`chip ${active(e.window) ? "on" : ""}`}>
            {e.key} {e.window}{active(e.window) ? " · ACTIVE" : ""}
          </span>
        ))}
        <span className={`chip ${mt5.connected ? "on" : ""}`}>MT5 {mt5.connected ? "connected" : "not connected"}</span>
      </div>

      <div className="section">
        <h2>Accounts</h2>
        <div className="card tblwrap">
          <table>
            <thead>
              <tr>
                <th>Strategy</th><th>Verdict</th><th>Balance</th><th>Return</th>
                <th>Max DD</th><th>Trades</th><th>Win rate</th><th>PF</th><th>Open</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {engines.map((e) => {
                const a = accounts[e.key];
                const s = acctStats(a, cfg.startBal);
                return (
                  <tr key={e.key}>
                    <td>
                      <Link href={`/s/${e.key}`} style={{ color: COLORS[e.key], fontWeight: 600 }}>
                        {e.name} →
                      </Link>
                    </td>
                    <td><span className={`badge ${e.verdict}`}>{e.verdict}</span></td>
                    <td>${fmt(a.bal)}</td>
                    <td className={s.ret >= 0 ? "pos" : "neg"}>{s.ret >= 0 ? "+" : ""}{fmt(s.ret, 1)}%</td>
                    <td>{fmt(a.maxDD, 1)}%</td>
                    <td>{a.trades.length}</td>
                    <td>{a.trades.length ? fmt(s.wr, 0) + "%" : "—"}</td>
                    <td>{s.pf === Infinity ? "∞" : fmt(s.pf)}</td>
                    <td>{a.pos ? (a.pos.side === "L" ? "Long" : "Short") : "—"}</td>
                    <td>{a.halted ? <span className="neg">halted</span> : <span className="pos">live</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="section">
        <h2>Equity — all six accounts, last 60 days</h2>
        <div className="card">
          <Chart height={340} series={engines.map((e) => ({
            name: e.key, color: COLORS[e.key], curve: accounts[e.key].curve,
          }))} />
        </div>
      </div>

      <div className="section">
        <h2>Latest trades — all strategies</h2>
        <div className="card tblwrap"><TradeTable trades={allTrades} showAcct /></div>
      </div>

      <div className="warn">
        Paper simulation on GC=F futures prices via Yahoo&apos;s rolling 60-day window — old trades
        age out as the window moves. $2.50 SL on $50 ≈ 5% real risk per trade. Each strategy has a
        matching MT5 EA (mt5/ folder in the repo) — run them on separate demo accounts and compare
        each real account against its paper twin here.
      </div>
    </div>
  );
}
