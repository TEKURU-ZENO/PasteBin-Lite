// Logical clock. When TEST_MODE is enabled, a valid `x-test-now-ms` request
// header overrides the wall clock so the grader can fast-forward past a TTL.
// Works with any headers-like object: a route handler's `req.headers`
// (a `Headers`) and a server component's `await headers()` both expose `.get`.
// A JavaScript Date is only valid up to 8.64e15 ms. We cap the logical clock
// well below that so that even with the largest allowed TTL added on top,
// expires_at stays inside Date's range and new Date(expires_at).toISOString()
// can never throw a RangeError. 8e15 ms is ~year 255760 — far past any real use.
const MAX_CLOCK_MS = 8_000_000_000_000_000;

export function getNow(headers: { get(name: string): string | null }): number {
  if (process.env.TEST_MODE === "1") {
    const raw = headers.get("x-test-now-ms");
    if (raw !== null && raw.trim() !== "") {
      const n = Number(raw);
      // Accept only a sane, positive, safe-integer millisecond timestamp within
      // the valid Date range. Anything else (NaN, negative, Infinity, beyond the
      // safe range, or past MAX_CLOCK_MS) is ignored so a malformed or absurd
      // clock can't corrupt expiry math or overflow Date.
      if (Number.isSafeInteger(n) && n > 0 && n <= MAX_CLOCK_MS) {
        return n;
      }
    }
  }
  return Date.now();
}
