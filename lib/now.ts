// Logical clock. When TEST_MODE is enabled, a valid `x-test-now-ms` request
// header overrides the wall clock so the grader can fast-forward past a TTL.
// Works with any headers-like object: a route handler's `req.headers`
// (a `Headers`) and a server component's `await headers()` both expose `.get`.
export function getNow(headers: { get(name: string): string | null }): number {
  if (process.env.TEST_MODE === "1") {
    const raw = headers.get("x-test-now-ms");
    if (raw !== null && raw.trim() !== "") {
      const n = Number(raw);
      if (Number.isFinite(n)) {
        return n;
      }
    }
  }
  return Date.now();
}
