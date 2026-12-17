import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { getRedis } from "@/lib/redis";
import { getNow } from "@/lib/now";
import { getOrigin } from "@/lib/origin";
import { createPasteSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const ONE_DAY_SECONDS = 86400;
const MAX_BODY_BYTES = 512 * 1024; // 512 KB — defense-in-depth guard before parsing

// POST /api/pastes — create a paste.
export async function POST(req: Request) {
  // Reject an obviously oversized body before reading it. The content length is
  // also bounded in the validation schema; this is a cheap first line.
  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  }

  // Malformed JSON body -> 400 JSON (never an unhandled throw).
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = createPasteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation_error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { content, ttl_seconds, max_views } = parsed.data;
  const now = getNow(req.headers);
  const id = nanoid(10);
  const key = `paste:${id}`;

  // Empty string means "no constraint". Expiry decisions always compare the
  // stored expires_at with the logical clock, independent of the Redis TTL.
  const expires_at = ttl_seconds ? now + ttl_seconds * 1000 : "";
  const remaining_views = max_views ?? "";

  try {
    const redis = getRedis();
    // Store the hash and its cleanup-only TTL in ONE atomic transaction, so the
    // key can never be left without its EXPIRE by a failed second round trip.
    // Logical expiry via expires_at still governs availability, so x-test-now-ms
    // works even past the real-time TTL.
    const tx = redis.multi();
    tx.hset(key, { content, created_at: now, expires_at, remaining_views });
    if (ttl_seconds) {
      tx.expire(key, ttl_seconds + ONE_DAY_SECONDS);
    }
    await tx.exec();
  } catch {
    return NextResponse.json({ error: "storage_unavailable" }, { status: 503 });
  }

  const origin = getOrigin(req.headers);
  return NextResponse.json({ id, url: `${origin}/p/${id}` }, { status: 201 });
}
