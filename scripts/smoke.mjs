#!/usr/bin/env node
/**
 * Smoke test for Pastebin Lite. Runs the grader's checklist against a running
 * instance using Node's global fetch (no dependencies).
 *
 * Usage:
 *   node scripts/smoke.mjs                       # defaults to http://localhost:3000
 *   node scripts/smoke.mjs http://localhost:3000
 *   node scripts/smoke.mjs https://your-app.vercel.app
 *
 * The x-test-now-ms checks require the server to run with TEST_MODE=1.
 */

const BASE = (process.argv[2] || process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");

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
    assert("healthz returns 200 with JSON", res.status === 200 && ct.includes("json") && json && "ok" in json, `status=${res.status}`);
  }

  // 2. create, then fetch returns same content
  {
    const content = "hello world " + Date.now();
    const { res, json } = await createPaste({ content });
    assert("create returns 201 with id+url", res.status === 201 && json?.id && json?.url, `status=${res.status}`);
    if (json?.id) {
      const got = await getPaste(json.id);
      assert("fetch returns same content", got.res.status === 200 && got.json?.content === content, `status=${got.res.status}`);
    }
  }

  // 3. /p/:id returns HTML containing the content
  {
    const content = "page-content-" + Date.now();
    const { json } = await createPaste({ content });
    if (json?.id) {
      const res = await fetch(`${BASE}/p/${json.id}`);
      const html = await res.text();
      assert("/p/:id returns HTML containing the content", res.status === 200 && html.includes(content), `status=${res.status}`);
    }
  }

  // 4. max_views=1 -> 200 then 404
  {
    const { json } = await createPaste({ content: "mv1", max_views: 1 });
    if (json?.id) {
      const a = await getPaste(json.id);
      const b = await getPaste(json.id);
      assert("max_views=1 gives 200 then 404", a.res.status === 200 && b.res.status === 404, `${a.res.status},${b.res.status}`);
    }
  }

  // 5. max_views=2 -> 200, 200, then 404
  {
    const { json } = await createPaste({ content: "mv2", max_views: 2 });
    if (json?.id) {
      const a = await getPaste(json.id);
      const b = await getPaste(json.id);
      const c = await getPaste(json.id);
      assert("max_views=2 gives 200,200,404", a.res.status === 200 && b.res.status === 200 && c.res.status === 404, `${a.res.status},${b.res.status},${c.res.status}`);
    }
  }

  // 6. TTL=60 -> 200 now, 404 at now+61000 (needs TEST_MODE=1)
  {
    const now = Date.now();
    const { json } = await createPaste({ content: "ttl60" }, { "x-test-now-ms": String(now) });
    if (json?.id) {
      const a = await getPaste(json.id, { "x-test-now-ms": String(now) });
      const b = await getPaste(json.id, { "x-test-now-ms": String(now + 61000) });
      // The above paste had no TTL; create a fresh one with TTL at the same logical "now".
      const made = await createPaste({ content: "ttl60b", ttl_seconds: 60 }, { "x-test-now-ms": String(now) });
      const id2 = made.json?.id;
      const c = id2 ? await getPaste(id2, { "x-test-now-ms": String(now) }) : { res: { status: 0 } };
      const d = id2 ? await getPaste(id2, { "x-test-now-ms": String(now + 61000) }) : { res: { status: 0 } };
      assert("TTL=60 is 200 at now and 404 at now+61s (TEST_MODE=1)", c.res.status === 200 && d.res.status === 404, `now=${c.res.status}, later=${d.res.status} (needs TEST_MODE=1)`);
      void a;
      void b;
    }
  }

  // 7. TTL + max_views: whichever triggers first wins (view limit here)
  {
    const now = Date.now();
    const { json } = await createPaste({ content: "both", ttl_seconds: 3600, max_views: 1 }, { "x-test-now-ms": String(now) });
    if (json?.id) {
      const a = await getPaste(json.id, { "x-test-now-ms": String(now) });
      const b = await getPaste(json.id, { "x-test-now-ms": String(now) });
      assert("TTL+max_views: view limit triggers first", a.res.status === 200 && b.res.status === 404, `${a.res.status},${b.res.status}`);
    }
  }

  // 8. invalid bodies all return 4xx with JSON
  {
    const cases = [
      ["empty object {}", {}],
      ['content ""', { content: "" }],
      ["ttl_seconds 0", { content: "x", ttl_seconds: 0 }],
      ['max_views "2" (string)', { content: "x", max_views: "2" }],
      ["malformed JSON", "{ not json"],
    ];
    for (const [label, body] of cases) {
      const { res, json } = await createPaste(body);
      assert(`invalid: ${label} -> 4xx JSON`, res.status >= 400 && res.status < 500 && json && "error" in json, `status=${res.status}`);
    }
  }

  // 9. 20 parallel fetches on max_views=5 -> exactly five 200s, no negatives
  {
    const { json } = await createPaste({ content: "concurrent", max_views: 5 });
    if (json?.id) {
      const results = await Promise.all(Array.from({ length: 20 }, () => getPaste(json.id)));
      const twoHundreds = results.filter((r) => r.res.status === 200).length;
      const minRemaining = Math.min(
        ...results.filter((r) => r.json && typeof r.json.remaining_views === "number").map((r) => r.json.remaining_views)
      );
      assert("20 parallel on max_views=5 -> exactly 5x 200", twoHundreds === 5, `got ${twoHundreds}`);
      assert("no negative remaining_views", !Number.isFinite(minRemaining) || minRemaining >= 0, `min=${minRemaining}`);
    }
  }

  // 10. unknown /api/* path returns JSON 404
  {
    const res = await fetch(`${BASE}/api/does-not-exist`);
    const ct = res.headers.get("content-type") || "";
    assert("unknown /api/* returns JSON 404", res.status === 404 && ct.includes("json"), `status=${res.status}, ct=${ct}`);
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
