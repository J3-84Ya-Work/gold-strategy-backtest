"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useDashState, acctStats, Chart, TradeTable, COLORS, fmt } from "../../ui";

export default function StrategyPage() {
  const params = useParams<{ key: string }>();
  const key = (params.key || "").toUpperCase();
  const { st, err } = useDashState();
  if (err) return <div className="wrap"><div className="err">Data feed error: {err}.</div></div>;
  if (!st) return <div className="wrap"><div className="empty">Loading live data…</div></div>;

  const engine = st.engines.find((e) => e.key === key);
  const a = st.accounts[key];
  if (!engine || !a) return <div className="wrap"><div className="err">Unknown strategy. <Link href="/overview">← Back</Link></div></div>;

  const s = acctStats(a, st.cfg.startBal);
  const color = COLORS[key];

  return (
    <div className="wrap">
      <Link className="crumb" href="/overview">← All strategies</Link>
      <div className="head">
        <h1 style={{ color }}>{engine.name}</h1>
        <span className="badge" style={{ alignSelf: "center" }}>{engine.window} UTC</span>
        <span className={`badge ${engine.verdict}`} style={{ alignSelf: "center" }}>backtest: {engine.verdict}</span>
      </div>
      <div className="meta">
        Own $50 paper account · gold ${fmt(a.price)} · last bar {new Date(a.lastBarT * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC
      </div>

      <div className="grid2">
        <div className="card">
          <h2>Account</h2>
          <div className="bal">
            ${fmt(a.bal)}
            <small className={s.ret >= 0 ? "pos" : "neg"}>{s.ret >= 0 ? "+" : ""}{fmt(s.ret, 1)}%</small>
            {a.halted && <small className="neg">HALTED</small>}
          </div>
          <div style={{ marginTop: 10 }}>
            <div className="kv"><span>Trades (60d)</span><span>{a.trades.length}</span></div>
            <div className="kv"><span>Win rate</span><span>{a.trades.length ? fmt(s.wr, 0) + "%" : "—"}</span></div>
            <div className="kv"><span>Profit factor</span><span>{s.pf === Infinity ? "∞" : fmt(s.pf)}</span></div>
            <div className="kv"><span>Max drawdown</span><span>{fmt(a.maxDD, 1)}%</span></div>
            <div className="kv"><span>Avg win / avg loss</span><span>${fmt(s.avgWin)} / ${fmt(s.avgLoss)}</span></div>
            <div className="kv"><span>Trades today</span><span>{a.tradesToday} / {st.cfg.maxTradesPerDay}</span></div>
          </div>
          {a.pos ? (
            <div className="openpos">
              <b>{a.pos.side === "L" ? "LONG" : "SHORT"}</b> {a.pos.lots} lot @ ${fmt(a.pos.entry)} ·
              SL ${fmt(a.pos.sl)} {a.pos.be ? "(breakeven, trailing)" : ""}
            </div>
          ) : (
            <div className="openpos" style={{ borderLeftColor: "var(--grid)", color: "var(--muted)" }}>
              No open position — waiting for setup in {engine.window} UTC
            </div>
          )}
        </div>
        <div className="card">
          <h2>Entry rules</h2>
          <ul className="rules">
            {engine.rules.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
          <h2 style={{ marginTop: 14 }}>Exit rules</h2>
          <ul className="rules">
            {engine.exit.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>
      </div>

      <div className="section">
        <h2>Equity — last 60 days</h2>
        <div className="card">
          <Chart height={280} series={[{ name: key, color, curve: a.curve }]} />
        </div>
      </div>

      <div className="section">
        <h2>All trades ({a.trades.length})</h2>
        <div className="card tblwrap">
          <TradeTable trades={[...a.trades].sort((x, y) => y.closeT - x.closeT)} />
        </div>
      </div>
    </div>
  );
}
