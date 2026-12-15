import { NextResponse } from "next/server";
import { fetchCandles, computeInd, simulate, thinCurve, CFG, ENGINES } from "@/lib/strategy";
import { getMt5State } from "@/lib/mt5store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const candles = await fetchCandles();
    const ind = computeInd(candles);
    const accounts: Record<string, unknown> = {};
    for (const e of ENGINES) {
      const r = simulate(candles, ind, e.key);
      accounts[e.key] = { ...r, curve: thinCurve(r.curve) };
    }
    return NextResponse.json({
      ok: true,
      updated: Date.now(),
      cfg: CFG,
      engines: ENGINES,
      accounts,
      mt5: getMt5State(),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 502 });
  }
}
