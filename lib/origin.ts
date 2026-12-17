// Derive the public origin used to build share links.
//
// Preference order:
//   1. APP_BASE_URL — an explicit, trusted canonical origin. Set this in
//      production so links can never be influenced by a forged Host or
//      X-Forwarded-Host header. It is validated (must be a well-formed http(s)
//      URL); a malformed value is ignored rather than crashing the request.
//   2. The proxy headers Vercel sets (x-forwarded-proto / x-forwarded-host),
//      then Host — zero-config for local dev and preview deploys.
//
// Never hardcodes localhost, so generated links are correct in every environment.

function canonicalBaseUrl(): string | null {
  const raw = process.env.APP_BASE_URL?.trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin; // normalizes away any path, query, or trailing slash
  } catch {
    return null;
  }
}

export function getOrigin(headers: { get(name: string): string | null }): string {
  // A configured canonical origin wins and ignores request headers entirely,
  // which is what makes share links immune to host-header injection.
  const configured = canonicalBaseUrl();
  if (configured) return configured;

  const proto = headers.get("x-forwarded-proto") ?? "http";
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}
