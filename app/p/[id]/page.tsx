import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { consumePaste } from "@/lib/consume";
import { getNow } from "@/lib/now";
import { CopyButton } from "./copy-button";

export const dynamic = "force-dynamic";

function timeUntil(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `in ${s} second${s === 1 ? "" : "s"}`;
  const m = Math.round(s / 60);
  if (m < 60) return `in ${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 48) return `in ${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  if (d < 14) return `in ${d} day${d === 1 ? "" : "s"}`;
  const w = Math.round(d / 7);
  return `in ${w} week${w === 1 ? "" : "s"}`;
}

// Viewing the HTML page consumes a view too, via the SAME atomic consume script
// as the API, so a paste is never shown past its limits. notFound() renders a
// real HTTP 404 through not-found.tsx.
export default async function PastePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await headers();
  const now = getNow(h);

  // A storage failure must not crash into Next's generic error page. Render a
  // calm, on-theme "try again" state instead; the paste itself is untouched.
  let result;
  try {
    result = await consumePaste(id, now);
  } catch {
    return (
      <main className="page">
        <a href="/" className="mark">
          <b>Ephemera</b>
          <span>a vanishing pastebin</span>
        </a>
        <section className="read">
          <div className="status">
            <span className="spent">The archive is unreachable right now.</span>
          </div>
          <div className="actions">
            <a className="btn-ghost" href={`/p/${id}`}>
              Try again
            </a>
            <a className="btn-ghost" href="/">
              Write a note
            </a>
          </div>
        </section>
      </main>
    );
  }

  if (!result.ok) {
    notFound();
  }

  const rv = result.remaining_views;
  let viewsLabel: string;
  let viewsClass = "";
  if (rv === null) {
    viewsLabel = "Unlimited reads";
  } else if (rv <= 0) {
    viewsLabel = "That was the last read — it's gone now";
    viewsClass = "spent";
  } else if (rv === 1) {
    viewsLabel = "1 read left";
    viewsClass = "emphatic";
  } else {
    viewsLabel = `${rv} reads left`;
  }

  const expiresLabel =
    result.expires_at === null ? "No expiry" : `Expires ${timeUntil(result.expires_at - now)}`;

  return (
    <main className="page">
      <a href="/" className="mark">
        <b>Ephemera</b>
        <span>a vanishing pastebin</span>
      </a>

      <section className="read">
        {/* React escapes the text and there is no dangerouslySetInnerHTML, so
            any markup or scripts in the content are rendered inert. */}
        <pre>{result.content}</pre>

        <div className="status">
          <span className={viewsClass}>{viewsLabel}</span>
          <span className="divider" aria-hidden="true" />
          <span>{expiresLabel}</span>
        </div>

        <div className="actions">
          <CopyButton text={result.content} />
          <a className="btn-ghost" href="/">
            Write a note
          </a>
        </div>
      </section>
    </main>
  );
}
