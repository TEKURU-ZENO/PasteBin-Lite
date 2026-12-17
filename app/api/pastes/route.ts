import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { getRedis } from "@/lib/redis";
import { getNow } from "@/lib/now";
import { getOrigin } from "@/lib/origin";
import { createPasteSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const ONE_DAY_SECONDS = 86400;
const MAX_BODY_BYTES = 512 * 1024; // 512 KB

// Read the request body while enforcing a hard byte cap. Counting bytes as we
// stream means a missing or dishonest Content-Length cannot smuggle an
// oversized payload past the guard: we stop reading (and cancel the stream) the
// moment the limit is crossed, so we never buffer the whole blob in memory.
async function readLimitedBody(
  req: Request,
  limit: number
): Promise<{ tooLarge: boolean; text: string }> {
  if (!req.body) {
    const text = await req.text();
    return { tooLarge: Buffer.byteLength(text) > limit, text };
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return { tooLarge: true, text: "" };
    }
    chunks.push(value);
  }
  return { tooLarge: false, text: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8") };
}

// POST /api/pastes — create a paste.
export async function POST(req: Request) {
  // Fast-reject honest clients that declare an oversized length, then enforce
  // the real cap while streaming (the declared length is not trusted).
  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  }

  let raw: string;
  try {
    const read = await readLimitedBody(req, MAX_BODY_BYTES);
    if (read.tooLarge) {
      return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
    }
    raw = read.text;
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  // Malformed (or empty) JSON body -> 400 JSON (never an unhandled throw).
  let body: unknown;
  try {
    body = JSON.parse(raw);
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
