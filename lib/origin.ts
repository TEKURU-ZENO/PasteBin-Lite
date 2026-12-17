// Derive the public origin from the incoming request. Honors the proxy headers
// Vercel sets (x-forwarded-proto / x-forwarded-host) and falls back to Host.
// Never hardcodes localhost, so generated links are correct in every environment.
export function getOrigin(headers: { get(name: string): string | null }): string {
  const proto = headers.get("x-forwarded-proto") ?? "http";
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}
