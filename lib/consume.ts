import { getRedis } from "./redis";

// Atomic "consume" of a paste. In ONE Redis round trip this script:
//   1. returns {0} if the key does not exist,
//   2. returns {0} if an expiry is set and now >= expires_at,
//   3. returns {0} if a view limit is set and already <= 0,
//   4. otherwise decrements the view count (when limited) and returns the content.
//
// Because the limit check and the decrement happen inside a single Lua script,
// concurrent fetches can never drive remaining_views below 0, and a paste is
// never served past its limit.
const CONSUME_SCRIPT = `
-- KEYS[1]=paste key, ARGV[1]=now ms
if redis.call('EXISTS', KEYS[1]) == 0 then return {0} end
local exp = redis.call('HGET', KEYS[1], 'expires_at')
if exp and exp ~= '' and tonumber(ARGV[1]) >= tonumber(exp) then return {0} end
local rv = redis.call('HGET', KEYS[1], 'remaining_views')
if rv and rv ~= '' then
  if tonumber(rv) <= 0 then return {0} end
  rv = redis.call('HINCRBY', KEYS[1], 'remaining_views', -1)
end
return {1, redis.call('HGET', KEYS[1], 'content'), rv or '', exp or ''}
`;

export type ConsumeResult =
  | { ok: false }
  | {
      ok: true;
      content: string;
      remaining_views: number | null;
      expires_at: number | null;
    };

function toNullableNumber(value: unknown): number | null {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function consumePaste(id: string, nowMs: number): Promise<ConsumeResult> {
  const redis = getRedis();
  const key = `paste:${id}`;

  const res = (await redis.eval(CONSUME_SCRIPT, [key], [String(nowMs)])) as unknown[];

  // Unavailable paths all return a single-element array whose head is 0.
  if (!Array.isArray(res) || Number(res[0]) !== 1) {
    return { ok: false };
  }

  return {
    ok: true,
    content: String(res[1] ?? ""),
    remaining_views: toNullableNumber(res[2]),
    expires_at: toNullableNumber(res[3]),
  };
}
