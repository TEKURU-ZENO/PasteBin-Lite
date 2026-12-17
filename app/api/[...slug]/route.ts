import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Catch-all for any unknown /api/* path. More specific routes (healthz, pastes,
// pastes/[id]) take precedence; everything else lands here so that EVERY API
// response is JSON, never Next's default HTML 404.
function notFoundJson() {
  return NextResponse.json({ error: "not_found" }, { status: 404 });
}

export const GET = notFoundJson;
export const POST = notFoundJson;
export const PUT = notFoundJson;
export const PATCH = notFoundJson;
export const DELETE = notFoundJson;
export const HEAD = notFoundJson;
export const OPTIONS = notFoundJson;
