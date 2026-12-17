import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

export const dynamic = "force-dynamic";

// Health check. Always returns HTTP 200 with { ok: boolean }. A short timeout
// guards against a hung Redis so the endpoint never blocks indefinitely.
export async function GET() {
  try {
    const redis = getRedis();
    const pong = await Promise.race([
      redis.ping(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("redis ping timeout")), 2000)
      ),
    ]);
    return NextResponse.json({ ok: Boolean(pong) });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
