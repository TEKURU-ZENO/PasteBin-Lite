const isDev = process.env.NODE_ENV !== "production";

// A reasonable baseline CSP. 'unsafe-inline' is needed for Next's hydration
// bootstrap and next/font's injected styles; 'unsafe-eval' is only added in
// development, where the dev server's HMR relies on it. External script sources
// are still blocked, which is the point.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

// Pastes are one-time / expiring, so their responses must never be cached by a
// browser or shared proxy. Scoped to the dynamic routes only, so Next's
// immutable static assets (/_next/static) keep their long-lived caching.
const noStore = [{ key: "Cache-Control", value: "no-store" }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: noStore },
      { source: "/p/:path*", headers: noStore },
    ];
  },
};

export default nextConfig;
