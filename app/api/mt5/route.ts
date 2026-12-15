import { NextResponse } from "next/server";
import { getMt5State } from "@/lib/mt5store";

export const dynamic = "force-dynamic";

// Public demo: read-only. The private deployment also accepts POSTed snapshots from MT5 EAs.
export async function GET() {
  return NextResponse.json(getMt5State());
}
