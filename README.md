# Pastebin Lite

A tiny Pastebin: create a text paste, get a shareable link, and view it — with optional time-based expiry (TTL) and/or a view-count limit. Once either constraint triggers, the paste becomes unavailable.

Built with **Next.js (App Router)** and **Upstash Redis**, deployable on **Vercel**.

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

## API

| Method | Path              | Description                                                             |
| ------ | ----------------- | ----------------------------------------------------------------------- |
| GET    | `/api/healthz`    | Always 200 `{ ok: boolean }`; `ok` reflects Redis reachability.         |
| POST   | `/api/pastes`     | Create a paste. Body: `{ content, ttl_seconds?, max_views? }`. → 201 `{ id, url }`. |
| GET    | `/api/pastes/:id` | Consume one view; 200 `{ content, remaining_views, expires_at }` or 404 `{ error }`. |
| GET    | `/p/:id`          | HTML view of the paste (also consumes a view). 404 page if unavailable. |

Validation: `content` must be a non-empty string (after trimming). `ttl_seconds` and `max_views`, if present, must be integers ≥ 1. Invalid bodies and malformed JSON return `4xx` with a JSON error.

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

- **Logical expiry vs. Redis cleanup TTL.** Availability is decided by comparing the stored `expires_at` with a logical "now", not by Redis key expiration. A real Redis `EXPIRE` of `ttl + 1 day` is set purely for eventual cleanup. Keeping expiry logical means a test clock (`x-test-now-ms`) can fast-forward past a TTL even though the key still physically exists.

- **HTML views count as views.** Visiting `/p/:id` runs the same consume script as the API, so a paste is never shown past its limits. Consequently, share links use plain `<a>` tags rather than Next's `<Link>`, because `<Link>` prefetching would silently consume views.

- **`force-dynamic`, no caching.** Every route and the paste page set `export const dynamic = "force-dynamic"` so Next never caches a consumed/expired paste.

- **URL derived from the request host.** Created links are built from `x-forwarded-proto` / `x-forwarded-host` (falling back to `Host`), so the same code produces correct URLs on localhost and on Vercel — no hardcoded hostnames. See [`lib/origin.ts`](lib/origin.ts).

- **XSS-safe rendering.** The paste page renders content inside `<pre>{content}</pre>`. React escapes it and there is no `dangerouslySetInnerHTML`, so script content in a paste is inert.

- **All API responses are JSON.** A catch-all `app/api/[...slug]/route.ts` returns a JSON 404 for any unknown `/api/*` path, so the API never falls back to Next's HTML error page.

## Test mode

When the server runs with `TEST_MODE=1`, a valid `x-test-now-ms` request header overrides the clock used for expiry decisions. This lets automated tests create a paste with a TTL and then "travel" past it. Outside test mode the header is ignored and the real clock is used.

## Deploy to Vercel

1. Push this repo to a public GitHub repository.
2. Import it into Vercel.
3. Add the Upstash Redis integration (or set `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` manually).
4. Set `TEST_MODE=1` in the Vercel environment variables.
5. Deploy, then run `node scripts/smoke.mjs https://your-app.vercel.app`.
