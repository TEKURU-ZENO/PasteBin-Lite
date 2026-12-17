import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { getRedis } from "@/lib/redis";
import { getNow } from "@/lib/now";
import { getOrigin } from "@/lib/origin";
import { createPasteSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const ONE_DAY_SECONDS = 86400;

// POST /api/pastes — create a paste.
export async function POST(req: Request) {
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

  const redis = getRedis();
  await redis.hset(key, {
    content,
    created_at: now,
    expires_at,
    remaining_views,
  });

  // Cleanup-only Redis TTL (ttl + 1 day). Logical expiry via expires_at still
  // governs availability, so x-test-now-ms works even past the real-time TTL.
  if (ttl_seconds) {
    await redis.expire(key, ttl_seconds + ONE_DAY_SECONDS);
  }

  const origin = getOrigin(req.headers);
  return NextResponse.json({ id, url: `${origin}/p/${id}` }, { status: 201 });
}
