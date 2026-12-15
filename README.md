# Gold Strategy Backtest Dashboard

**Live demo:** [gold-strategy-backtest.vercel.app](https://gold-strategy-backtest.vercel.app)

Intraday strategy engines for gold futures (GC=F), each backtested on the last 60 days of 15-minute candles on every page load: equity curve, trades with entry, exit, reason and P&L, win rate and drawdown, under a small-account risk model (risk per trade, lot caps, break-even and trailing stops, daily-loss and total-drawdown halts).

> This one is live, not mocked: `/api/state` is a Vercel serverless function that pulls public candles from Yahoo Finance and runs the simulation server-side. The private deployment also mirrors real MT5 accounts (Expert Advisors push snapshots to `/api/mt5`); in this public build that endpoint is read-only and empty.
>
> Research tool, not financial advice. Backtests include a fixed spread but no slippage.

## What it does

- **Engines** (see `lib/strategy.ts`): each with its own session window and entry logic, run over the same candles.
- **Risk model** (`CFG`): starting balance, % risk per trade, min/max lot, stop distance, break-even at 1R, trailing stop, max trades per day, daily-loss and total-drawdown kill switches.
- **Overview** compares engines side by side; each engine page lists every simulated trade with the reason it fired.

## Stack

Next.js · React · TypeScript · Vercel serverless functions · Yahoo Finance chart API

## Run locally

```bash
npm install
npm run dev
```

---

Built by [Jatin Chourasiya](https://jatinchourasiya.com).
