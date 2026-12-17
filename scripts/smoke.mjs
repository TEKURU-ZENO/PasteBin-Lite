#!/usr/bin/env node
/**
 * Smoke test for Pastebin Lite. Runs the grader's checklist (plus a few extra
 * hardening checks) against a running instance using Node's global fetch.
 *
 * Usage:
 *   node scripts/smoke.mjs                       # defaults to http://localhost:3000
 *   node scripts/smoke.mjs https://your-app.vercel.app
 *
 * The x-test-now-ms checks require the server to run with TEST_MODE=1.
 */

import net from "node:net";

const BASE = (process.argv[2] || process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const BASE_URL_OBJ = new URL(BASE);

let passed = 0;
let failed = 0;

function ok(name) {
  passed++;
  console.log(`  PASS  ${name}`);
}
function bad(name, detail) {
  failed++;
  console.log(`  FAIL  ${name}${detail ? `  — ${detail}` : ""}`);
}
function assert(name, cond, detail) {
  cond ? ok(name) : bad(name, detail);
}

// Returns the created id, or records an explicit failure (no silent skips).
function requireId(name, json) {
  if (json && json.id) return json.id;
  bad(name, "setup failed: paste was not created");
  return null;
}

async function createPaste(body, headers = {}) {
  const res = await fetch(`${BASE}/api/pastes`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON */
  }
  return { res, json };
}

async function getPaste(id, headers = {}) {
  const res = await fetch(`${BASE}/api/pastes/${id}`, { headers });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON */
  }
  return { res, json };
}

// Open a raw TCP connection and send a hand-crafted POST, so we can set a
// deliberately dishonest Content-Length that fetch() would otherwise overwrite.
// Resolves to the HTTP status code. http only (no TLS).
function rawPost(pathname, extraHeaderLines, body) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(
      { host: BASE_URL_OBJ.hostname, port: Number(BASE_URL_OBJ.port || 80) },
      () => {
        const head =
          `POST ${pathname} HTTP/1.1\r\n` +
          `Host: ${BASE_URL_OBJ.host}\r\n` +
          extraHeaderLines.map((l) => `${l}\r\n`).join("") +
          `Connection: close\r\n\r\n`;
        socket.write(head);
        socket.write(body, () => {});
      }
    );
    let data = "";
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const statusLine = data.split("\r\n", 1)[0] || "";
      const m = statusLine.match(/HTTP\/1\.\d (\d{3})/);
      resolve(m ? Number(m[1]) : 0);
    };
    socket.setTimeout(8000, () => {
      socket.destroy();
      if (!settled) {
        settled = true;
        reject(new Error("raw socket timeout"));
      }
    });
    socket.on("data", (d) => {
      data += d.toString("latin1");
    });
    socket.on("end", finish);
    socket.on("close", finish);
    socket.on("error", (e) => {
      if (data) finish();
      else if (!settled) {
        settled = true;
        reject(e);
      }
    });
  });
}

async function main() {
  console.log(`\nSmoke testing: ${BASE}\n`);

  // 1. healthz
  {
    const res = await fetch(`${BASE}/api/healthz`);
    const ct = res.headers.get("content-type") || "";
    let json = null;
    try {
      json = await res.json();
    } catch {
      /* ignore */
    }
    assert(
      "healthz returns 200 with JSON",
      res.status === 200 && ct.includes("json") && json && "ok" in json,
      `status=${res.status}`
    );
  }

  // 2. create, then fetch returns same content
  {
    const content = "hello world " + Date.now();
    const { res, json } = await createPaste({ content });
    assert("create returns 201 with id+url", res.status === 201 && json?.id && json?.url, `status=${res.status}`);
    const id = requireId("create/fetch round-trip", json);
    if (id) {
      const got = await getPaste(id);
      assert("fetch returns same content", got.res.status === 200 && got.json?.content === content, `status=${got.res.status}`);
    }
  }

  // 3. /p/:id returns HTML containing the content
  {
    const content = "page-content-" + Date.now();
    const { json } = await createPaste({ content });
    const id = requireId("/p/:id HTML", json);
    if (id) {
      const res = await fetch(`${BASE}/p/${id}`);
      const html = await res.text();
      assert("/p/:id returns HTML containing the content", res.status === 200 && html.includes(content), `status=${res.status}`);
    }
  }

  // 4. max_views=1 -> 200 then 404
  {
    const { json } = await createPaste({ content: "mv1", max_views: 1 });
    const id = requireId("max_views=1", json);
    if (id) {
      const a = await getPaste(id);
      const b = await getPaste(id);
      assert("max_views=1 gives 200 then 404", a.res.status === 200 && b.res.status === 404, `${a.res.status},${b.res.status}`);
    }
  }

  // 5. max_views=2 -> 200, 200, then 404
  {
    const { json } = await createPaste({ content: "mv2", max_views: 2 });
    const id = requireId("max_views=2", json);
    if (id) {
      const a = await getPaste(id);
      const b = await getPaste(id);
      const c = await getPaste(id);
      assert("max_views=2 gives 200,200,404", a.res.status === 200 && b.res.status === 200 && c.res.status === 404, `${a.res.status},${b.res.status},${c.res.status}`);
    }
  }

  // 6. TTL=60 -> 200 at now, 404 at now+61s (needs TEST_MODE=1)
  {
    const now = Date.now();
    const { json } = await createPaste({ content: "ttl60", ttl_seconds: 60 }, { "x-test-now-ms": String(now) });
    const id = requireId("TTL=60", json);
    if (id) {
      const atNow = await getPaste(id, { "x-test-now-ms": String(now) });
      const later = await getPaste(id, { "x-test-now-ms": String(now + 61000) });
      assert(
        "TTL=60 is 200 at now and 404 at now+61s (TEST_MODE=1)",
        atNow.res.status === 200 && later.res.status === 404,
        `now=${atNow.res.status}, later=${later.res.status} (needs TEST_MODE=1)`
      );
    }
  }

  // 7. TTL + max_views: whichever triggers first wins (view limit here)
  {
    const now = Date.now();
    const { json } = await createPaste({ content: "both", ttl_seconds: 3600, max_views: 1 }, { "x-test-now-ms": String(now) });
    const id = requireId("TTL+max_views", json);
    if (id) {
      const a = await getPaste(id, { "x-test-now-ms": String(now) });
      const b = await getPaste(id, { "x-test-now-ms": String(now) });
      assert("TTL+max_views: view limit triggers first", a.res.status === 200 && b.res.status === 404, `${a.res.status},${b.res.status}`);
    }
  }

  // 8. invalid bodies all return 4xx with JSON
  {
    const cases = [
      ["empty object {}", {}],
      ['content ""', { content: "" }],
      ["content whitespace-only", { content: "   \n  " }],
      ["content is a number", { content: 5 }],
      ["content is null", { content: null }],
      ["content is boolean", { content: true }],
      ["ttl_seconds 0", { content: "x", ttl_seconds: 0 }],
      ["ttl_seconds negative", { content: "x", ttl_seconds: -5 }],
      ["ttl_seconds decimal", { content: "x", ttl_seconds: 1.5 }],
      ['ttl_seconds "60" (string)', { content: "x", ttl_seconds: "60" }],
      ["max_views 0", { content: "x", max_views: 0 }],
      ["max_views negative", { content: "x", max_views: -1 }],
      ["max_views decimal", { content: "x", max_views: 2.5 }],
      ['max_views "2" (string)', { content: "x", max_views: "2" }],
      ["unknown extra property", { content: "x", admin: true }],
      ["ttl_seconds over cap", { content: "x", ttl_seconds: 40_000_000 }],
      ["max_views over cap", { content: "x", max_views: 5_000_000 }],
      ["ttl_seconds unsafe-large integer", { content: "x", ttl_seconds: Number.MAX_SAFE_INTEGER + 2 }],
      ["malformed JSON", "{ not json"],
    ];
    for (const [label, body] of cases) {
      const { res, json } = await createPaste(body);
      assert(`invalid: ${label} -> 4xx JSON`, res.status >= 400 && res.status < 500 && json && "error" in json, `status=${res.status}`);
    }
  }

  // 8b. Unicode + multiline content survives a round-trip byte-for-byte
  {
    const content = "héllo 🌍 café\nsecond line\twith a tab\n日本語 — ok";
    const { json } = await createPaste({ content });
    const id = requireId("unicode/multiline", json);
    if (id) {
      const got = await getPaste(id);
      assert("unicode + multiline round-trip exactly", got.res.status === 200 && got.json?.content === content, `status=${got.res.status}`);
    }
  }

  // 9. oversized body -> 413 (body-size guard), with and without Content-Length
  {
    const huge = "x".repeat(600 * 1024); // 600 KB > 512 KB guard
    const { res, json } = await createPaste({ content: huge });
    assert("oversized body -> 413 JSON", res.status === 413 && json && "error" in json, `status=${res.status}`);
  }
  {
    // A streamed body carries no Content-Length (chunked), so this reaches the
    // server only through the streaming byte-counter, not the header fast-path.
    const payload = new TextEncoder().encode(JSON.stringify({ content: "x".repeat(600 * 1024) }));
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(payload);
        c.close();
      },
    });
    let status = 0;
    try {
      const res = await fetch(`${BASE}/api/pastes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: stream,
        duplex: "half",
      });
      status = res.status;
    } catch (e) {
      bad("oversized body without Content-Length -> 413", String(e));
    }
    if (status) assert("oversized body without Content-Length -> 413", status === 413, `status=${status}`);
  }

  // 10. missing paste -> 404 JSON
  {
    const res = await fetch(`${BASE}/api/pastes/definitely-not-a-real-id`);
    const ct = res.headers.get("content-type") || "";
    assert("missing paste -> 404 JSON", res.status === 404 && ct.includes("json"), `status=${res.status}, ct=${ct}`);
  }

  // 11. 20 parallel fetches on max_views=5 -> exactly five 200s, no negatives
  {
    const { json } = await createPaste({ content: "concurrent", max_views: 5 });
    const id = requireId("concurrent max_views=5", json);
    if (id) {
      const results = await Promise.all(Array.from({ length: 20 }, () => getPaste(id)));
      const twoHundreds = results.filter((r) => r.res.status === 200).length;
      const remainings = results
        .filter((r) => r.json && typeof r.json.remaining_views === "number")
        .map((r) => r.json.remaining_views);
      const minRemaining = remainings.length ? Math.min(...remainings) : Infinity;
      assert("20 parallel on max_views=5 -> exactly 5x 200", twoHundreds === 5, `got ${twoHundreds}`);
      assert("no negative remaining_views", minRemaining >= 0, `min=${minRemaining}`);
    }
  }

  // 12. unknown /api/* path returns JSON 404
  {
    const res = await fetch(`${BASE}/api/does-not-exist`);
    const ct = res.headers.get("content-type") || "";
    assert("unknown /api/* returns JSON 404", res.status === 404 && ct.includes("json"), `status=${res.status}, ct=${ct}`);
  }

  // 13. security headers present on a page response
  {
    const res = await fetch(`${BASE}/`);
    const nosniff = (res.headers.get("x-content-type-options") || "").toLowerCase() === "nosniff";
    const csp = (res.headers.get("content-security-policy") || "").length > 0;
    assert("security headers present (nosniff + CSP)", nosniff && csp, `nosniff=${nosniff}, csp=${csp}`);
  }

  // 14. paste responses are not cacheable (Cache-Control: no-store)
  {
    const { json } = await createPaste({ content: "cache-check-" + Date.now() });
    const id = requireId("no-store header", json);
    if (id) {
      const res = await fetch(`${BASE}/api/pastes/${id}`);
      await res.text();
      const cc = (res.headers.get("cache-control") || "").toLowerCase();
      assert("paste API sends Cache-Control: no-store", cc.includes("no-store"), `cache-control=${cc}`);
    }
  }

  // 15. exact TTL boundary: consume uses now >= expires_at, so at now === expires_at it is gone
  {
    const now = Date.now();
    const { json } = await createPaste({ content: "boundary", ttl_seconds: 60 }, { "x-test-now-ms": String(now) });
    const id = requireId("TTL boundary", json);
    if (id) {
      // No view limit, so these reads don't consume each other.
      const before = await getPaste(id, { "x-test-now-ms": String(now + 59999) }); // 1 ms before expiry
      const atExpiry = await getPaste(id, { "x-test-now-ms": String(now + 60000) }); // exactly expires_at
      assert(
        "TTL boundary: 200 at expires_at-1ms, 404 at expires_at (now>=expires_at)",
        before.res.status === 200 && atExpiry.res.status === 404,
        `before=${before.res.status}, at=${atExpiry.res.status} (needs TEST_MODE=1)`
      );
    }
  }

  // 16. the HTML route enforces the view limit too (regression for /p/:id consumption)
  {
    const content = "html-mv1-" + Date.now();
    const { json } = await createPaste({ content, max_views: 1 });
    const id = requireId("HTML max_views=1", json);
    if (id) {
      const first = await fetch(`${BASE}/p/${id}`);
      const firstHtml = await first.text();
      const second = await fetch(`${BASE}/p/${id}`);
      assert(
        "HTML /p/:id with max_views=1: 200 then 404",
        first.status === 200 && firstHtml.includes(content) && second.status === 404,
        `first=${first.status}, second=${second.status}`
      );
    }
  }

  // 17. host-header handling. With APP_BASE_URL set (matching the server), a forged
  //     X-Forwarded-Host must be ignored; unset, the documented fallback uses it.
  {
    const expectedBase = process.env.APP_BASE_URL?.trim();
    const { res, json } = await createPaste(
      { content: "host-" + Date.now() },
      { "x-forwarded-host": "evil.example.com", "x-forwarded-proto": "https" }
    );
    if (res.status === 201 && json?.url) {
      if (expectedBase) {
        assert("forged X-Forwarded-Host ignored (APP_BASE_URL set)", json.url.startsWith(expectedBase), `url=${json.url}`);
      } else {
        assert("no APP_BASE_URL: share URL reflects request host (documented fallback)", json.url.includes("evil.example.com"), `url=${json.url}`);
      }
    } else {
      bad("host-header handling", `create failed status=${res.status}`);
    }
  }

  // 18. a dishonest (too-small) Content-Length cannot smuggle a larger body (http only)
  if (BASE_URL_OBJ.protocol === "http:") {
    const body = Buffer.from(JSON.stringify({ content: "x".repeat(2048) }));
    let status = 0;
    try {
      // Declare 5 bytes but send ~2 KB: HTTP framing stops the handler at the
      // declared length, so the extra bytes are never parsed or stored. The
      // server must answer 4xx and stay healthy — no crash, no 5xx.
      status = await rawPost("/api/pastes", ["Content-Type: application/json", "Content-Length: 5"], body);
    } catch (e) {
      bad("misleading Content-Length handled safely", String(e));
    }
    if (status) {
      assert("misleading Content-Length -> 4xx (no bypass, no 5xx)", status >= 400 && status < 500, `status=${status}`);
      const hz = await fetch(`${BASE}/api/healthz`);
      assert("server healthy after misleading Content-Length", hz.status === 200, `healthz=${hz.status}`);
    }
  } else {
    console.log("  SKIP  misleading Content-Length (raw socket test runs over http only)");
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
