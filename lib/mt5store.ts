// Real-account mirror: latest snapshot per MT5 account.
// EAs push a full snapshot every 60s and on every fill, so in-memory storage
// is enough — after a serverless cold start the next heartbeat (≤60s away)
// repopulates everything. MT5 terminal remains the source of truth.

export type Mt5Snapshot = {
  account: string; strategy?: string; symbol?: string;
  balance?: number; equity?: number; halted?: boolean;
  pos?: { side: string; lots: number; entry: number; sl: number; profit: number } | null;
  deals?: { time: number; lots: number; price: number; profit: number }[];
  received: number;
};

const snapshots = new Map<string, Mt5Snapshot>();

export function addMt5Snapshot(s: Omit<Mt5Snapshot, "received">) {
  if (!s.account) return;
  snapshots.set(String(s.account), { ...s, received: Date.now() });
}

export function getMt5State() {
  const accounts = [...snapshots.values()].sort((a, b) =>
    (a.strategy ?? "").localeCompare(b.strategy ?? ""));
  return { connected: accounts.length > 0, accounts };
}
