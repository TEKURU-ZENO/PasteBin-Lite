import { NextResponse } from "next/server";
import { consumePaste } from "@/lib/consume";
import { getNow } from "@/lib/now";

export const dynamic = "force-dynamic";

// GET /api/pastes/:id — consume one view and return the paste, or 404 if it is
// unavailable (missing, expired, or out of views).
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const now = getNow(req.headers);

  // A storage failure is a 503 (JSON), distinct from a genuinely missing paste.
  const result = await consumePaste(id, now).catch(() => null);
  if (result === null) {
    return NextResponse.json({ error: "storage_unavailable" }, { status: 503 });
  }
  if (!result.ok) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  return NextResponse.json({
    content: result.content,
    remaining_views: result.remaining_views,
    expires_at:
      result.expires_at === null ? null : new Date(result.expires_at).toISOString(),
  });
}
