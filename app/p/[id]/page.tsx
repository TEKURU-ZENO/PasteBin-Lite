import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { consumePaste } from "@/lib/consume";
import { getNow } from "@/lib/now";

export const dynamic = "force-dynamic";

// Viewing the HTML page consumes a view too, using the SAME atomic consume
// script as the API, so a paste is never shown past its limits. notFound()
// renders a real HTTP 404 via not-found.tsx.
export default async function PastePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await headers();
  const now = getNow(h);
  const result = await consumePaste(id, now);

  if (!result.ok) {
    notFound();
  }

  const remaining =
    result.remaining_views === null ? "unlimited" : String(result.remaining_views);
  const expires =
    result.expires_at === null ? "never" : new Date(result.expires_at).toISOString();

  return (
    <main>
      <h1>Paste</h1>
      {/* React escapes text and there is no dangerouslySetInnerHTML, so any
          scripts in the content are rendered inert. */}
      <pre>{result.content}</pre>
      <p className="meta">
        Remaining views: {remaining} &middot; Expires: {expires}
      </p>
      <p className="meta">
        <a href="/">Create another paste</a>
      </p>
    </main>
  );
}
