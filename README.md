# Pastebin Lite

A tiny Pastebin: create a text paste, get a shareable link, and view it — with optional time-based expiry (TTL) and/or a view-count limit. Once either constraint triggers, the paste becomes unavailable.

Built with **Next.js (App Router)** and **Upstash Redis**, deployable on **Vercel**.

The UI is themed as **"Ephemera"** — a vanishing note. It leans into the fact that a paste disappears: a warm archival palette (ink / vellum / brass), a Fraunces + Hanken Grotesk type pairing via `next/font`, a live character counter, TTL and view-count presets, copy-to-clipboard, and a human-readable countdown ("1 read left", "last read", "vanished") on the view page. It is responsive, keyboard-accessible, and respects `prefers-reduced-motion`.

## Run locally

```bash
npm install
cp .env.example .env.local   # Windows PowerShell: Copy-Item .env.example .env.local
# fill in UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, and set TEST_MODE=1
npm run dev
```

Then open http://localhost:3000.

You need an Upstash Redis database (free tier). Create one at [console.upstash.com](https://console.upstash.com) or via the Upstash integration on the Vercel Marketplace, then copy its **REST URL** and **REST token** into `.env.local`.

Run the smoke test against a running instance:

```bash
npm run smoke                              # defaults to http://localhost:3000
node scripts/smoke.mjs https://your-app.vercel.app
```

(The TTL checks need the server running with `TEST_MODE=1`.)

The suite ([`scripts/smoke.mjs`](scripts/smoke.mjs)) covers the full lifecycle: create/read round-trips, TTL and view-limit expiry (using the `x-test-now-ms` clock), the exact TTL boundary (`now >= expires_at`), enforcement of the view limit on the HTML `/p/:id` route as well as the API, the invalid-input matrix (missing/empty/non-string content, negative/decimal/string/over-cap/unsafe-large `ttl_seconds` and `max_views`, unknown extra properties, malformed JSON), Unicode/multiline round-trips, oversized bodies → `413` (with an honest and a chunked/no-`Content-Length` request, plus a raw-socket check that a dishonest small `Content-Length` can't smuggle a larger body), missing paste → `404`, a 20-way concurrent read that returns exactly the view limit with no negative counts, host-header handling (a forged `X-Forwarded-Host` is reflected without `APP_BASE_URL` and ignored with it), security headers, and `Cache-Control: no-store`. Set `APP_BASE_URL` for the smoke run as well to exercise the canonical-origin branch.

## API

| Method | Path              | Description                                                             |
| ------ | ----------------- | ----------------------------------------------------------------------- |
| GET    | `/api/healthz`    | Always 200 `{ ok: boolean }`; `ok` reflects Redis reachability.         |
| POST   | `/api/pastes`     | Create a paste. Body: `{ content, ttl_seconds?, max_views? }`. → 201 `{ id, url }`. |
| GET    | `/api/pastes/:id` | Consume one view; 200 `{ content, remaining_views, expires_at }` or 404 `{ error }`. |
| GET    | `/p/:id`          | HTML view of the paste (also consumes a view). 404 page if unavailable. |

Validation: `content` must be a non-empty string (after trimming), up to 400,000 characters. `ttl_seconds` and `max_views`, if present, must be integers ≥ 1. The body schema is `.strict()`, so unknown properties are rejected. Invalid bodies and malformed JSON return `4xx` with a JSON error.

Error responses: a request body larger than 512 KB is rejected with `413` before parsing; if Redis is unreachable while creating or reading a paste, the API returns a JSON `503 { error: "storage_unavailable" }` rather than an unhandled 500.

## Persistence layer

**Upstash Redis**, accessed over its REST API via `@upstash/redis`.

- It persists across serverless invocations — a plain in-memory `Map` would be lost between (and not shared across) Vercel lambda instances.
- Each call is a single stateless HTTP request, so there is nothing to connect or migrate at startup, and it fits the serverless model cleanly.
- It supports atomic **Lua scripts**, which is what makes the view-limit logic race-free.

Each paste is one Redis hash under `paste:<id>`:

| field             | value                                      |
| ----------------- | ------------------------------------------ |
| `content`         | the paste text                             |
| `created_at`      | creation time (ms)                         |
| `expires_at`      | expiry time (ms), or `""` for no expiry    |
| `remaining_views` | remaining views (int), or `""` for unlimited |

## Design decisions

- **Atomic consume script.** A single Lua script checks existence, expiry, and the view limit, then decrements the count — all in one atomic Redis operation. The check and the decrement cannot interleave, so concurrent fetches can never drive `remaining_views` below 0, and a paste is never served past its limit. This is what makes the concurrency test and the "no negative views" test pass together. See [`lib/consume.ts`](lib/consume.ts).

- **Atomic create.** Creation writes the paste hash and sets its cleanup `EXPIRE` in a single Redis `MULTI` transaction, so a paste is never left half-written (stored without its expiry) if an invocation dies between the two commands. See [`app/api/pastes/route.ts`](app/api/pastes/route.ts).

- **Logical expiry vs. Redis cleanup TTL.** Availability is decided by comparing the stored `expires_at` with a logical "now", not by Redis key expiration. A real Redis `EXPIRE` of `ttl + 1 day` is set purely for eventual cleanup. Keeping expiry logical means a test clock (`x-test-now-ms`) can fast-forward past a TTL even though the key still physically exists.

- **HTML views count as views.** Visiting `/p/:id` runs the same consume script as the API, so a paste is never shown past its limits. Consequently, share links use plain `<a>` tags rather than Next's `<Link>`, because `<Link>` prefetching would silently consume views.

- **`force-dynamic`, no caching.** Every route and the paste page set `export const dynamic = "force-dynamic"` so Next never caches a consumed/expired paste.

- **Canonical origin, with a request-host fallback.** If `APP_BASE_URL` is set to a valid http(s) URL, share links use it verbatim and ignore the `Host` / `X-Forwarded-Host` headers — so a forged host header can't spoof a link. If it is unset (local dev, preview deploys), links fall back to `x-forwarded-proto` / `x-forwarded-host` (then `Host`), so the same code produces correct URLs everywhere with no hardcoded hostnames. See [`lib/origin.ts`](lib/origin.ts).

- **XSS-safe rendering.** The paste page renders content inside `<pre>{content}</pre>`. React escapes it and there is no `dangerouslySetInnerHTML`, so script content in a paste is inert.

- **All API responses are JSON.** A catch-all `app/api/[...slug]/route.ts` returns a JSON 404 for any unknown `/api/*` path, so the API never falls back to Next's HTML error page.

- **Security headers.** [`next.config.mjs`](next.config.mjs) sends a Content-Security-Policy plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and `X-DNS-Prefetch-Control: off` on every response. The CSP only relaxes `script-src` with `'unsafe-eval'` in development; production stays tight and still renders `next/font` and hydrates without violations.

## Test mode

When the server runs with `TEST_MODE=1`, a valid `x-test-now-ms` request header overrides the clock used for expiry decisions. This lets automated tests create a paste with a TTL and then "travel" past it. Outside test mode the header is ignored and the real clock is used. The accepted timestamp is bounded to a positive, safe integer within JavaScript's valid `Date` range, so a malformed or absurd value can't corrupt expiry math.

> ⚠️ **Enable `TEST_MODE=1` only in a grading or test environment.** On a real production deployment it would let any caller manipulate expiry decisions via `x-test-now-ms` (e.g. read a paste that has logically expired). It is enabled here solely so the grader's TTL checks can run; a genuine production deploy should leave it unset.

## Deploy to Vercel

1. Push this repo to a public GitHub repository.
2. Import it into Vercel.
3. Add the Upstash Redis integration (or set `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` manually).
4. Optionally set `APP_BASE_URL` to the deployment's canonical URL (e.g. `https://your-app.vercel.app`) so share links ignore the request host.
5. Set `TEST_MODE=1` **only** for the grading deployment (see the warning above); leave it unset for a real production deploy.
6. Deploy, then run `node scripts/smoke.mjs https://your-app.vercel.app`.
