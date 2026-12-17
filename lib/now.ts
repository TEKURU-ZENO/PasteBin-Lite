// Logical clock. When TEST_MODE is enabled, a valid `x-test-now-ms` request
// header overrides the wall clock so the grader can fast-forward past a TTL.
// Works with any headers-like object: a route handler's `req.headers`
// (a `Headers`) and a server component's `await headers()` both expose `.get`.
export function getNow(headers: { get(name: string): string | null }): number {
  if (process.env.TEST_MODE === "1") {
    const raw = headers.get("x-test-now-ms");
    if (raw !== null && raw.trim() !== "") {
      const n = Number(raw);
      // Accept only a sane, positive, safe-integer millisecond timestamp.
      // Anything else (NaN, negative, Infinity, or beyond the safe range) is
      // ignored so a malformed clock can't corrupt expiry math.
      if (Number.isSafeInteger(n) && n > 0) {
        return n;
      }
    }
  }
  return Date.now();
}
