"use client";

import { useState } from "react";

const TTL_PRESETS: { label: string; seconds: string }[] = [
  { label: "10 min", seconds: "600" },
  { label: "1 hour", seconds: "3600" },
  { label: "1 day", seconds: "86400" },
  { label: "1 week", seconds: "604800" },
];

const VIEW_PRESETS: { label: string; views: string }[] = [
  { label: "Once", views: "1" },
  { label: "5 times", views: "5" },
  { label: "25 times", views: "25" },
];

export default function Home() {
  const [content, setContent] = useState("");
  const [ttl, setTtl] = useState("");
  const [maxViews, setMaxViews] = useState("");
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setUrl(null);
    setError(null);
    setCopied(false);

    const payload: Record<string, unknown> = { content };
    if (ttl.trim() !== "") payload.ttl_seconds = Number(ttl);
    if (maxViews.trim() !== "") payload.max_views = Number(maxViews);

    try {
      const res = await fetch("/api/pastes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError("That note couldn't be saved. Check the content and limits, then try again.");
      } else {
        setUrl(data.url);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable; the link is still selectable above */
    }
  }

  return (
    <main className="page">
      <a href="/" className="mark">
        <b>Ephemera</b>
        <span>a vanishing pastebin</span>
      </a>

      <section className="hero">
        <h1>
          Write a note that <em>doesn&rsquo;t stay.</em>
        </h1>
        <p>Share a link, and let it disappear after a set time or a number of reads — whichever comes first.</p>
      </section>

      <form onSubmit={onSubmit}>
        <div className="sheet">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Type or paste your text here…"
            aria-label="Note content"
            required
          />
          <div className="sheet-foot">
            {content.length.toLocaleString()} {content.length === 1 ? "character" : "characters"}
          </div>
        </div>

        <div className="controls">
          <h2>How it disappears</h2>

          <div className="control">
            <span className="control-label">After a time</span>
            <div className="pills">
              <button
                type="button"
                className="pill"
                aria-pressed={ttl === ""}
                onClick={() => setTtl("")}
              >
                Never
              </button>
              {TTL_PRESETS.map((p) => (
                <button
                  key={p.seconds}
                  type="button"
                  className="pill"
                  aria-pressed={ttl === p.seconds}
                  onClick={() => setTtl(p.seconds)}
                >
                  {p.label}
                </button>
              ))}
              <input
                className="custom"
                type="number"
                min={1}
                step={1}
                value={TTL_PRESETS.some((p) => p.seconds === ttl) ? "" : ttl}
                onChange={(e) => setTtl(e.target.value)}
                placeholder="sec"
                aria-label="Custom expiry in seconds"
              />
            </div>
          </div>

          <div className="control">
            <span className="control-label">After a number of reads</span>
            <div className="pills">
              <button
                type="button"
                className="pill"
                aria-pressed={maxViews === ""}
                onClick={() => setMaxViews("")}
              >
                Unlimited
              </button>
              {VIEW_PRESETS.map((p) => (
                <button
                  key={p.views}
                  type="button"
                  className="pill"
                  aria-pressed={maxViews === p.views}
                  onClick={() => setMaxViews(p.views)}
                >
                  {p.label}
                </button>
              ))}
              <input
                className="custom"
                type="number"
                min={1}
                step={1}
                value={VIEW_PRESETS.some((p) => p.views === maxViews) ? "" : maxViews}
                onChange={(e) => setMaxViews(e.target.value)}
                placeholder="reads"
                aria-label="Custom view limit"
              />
            </div>
          </div>
        </div>

        <div className="create">
          <button type="submit" className="btn-primary" disabled={loading || content.trim() === ""}>
            {loading ? "Creating…" : "Create link"}
          </button>
          <span className="hint">
            {ttl === "" && maxViews === ""
              ? "This note will stay until you say otherwise."
              : "This note will disappear once its limit is reached."}
          </span>
        </div>
      </form>

      {url && (
        <div className="result">
          <div className="caption">Your note is live.</div>
          {/* Plain <a>, not <Link>: prefetch would otherwise consume a view. */}
          <a className="link" href={url}>
            {url}
          </a>
          <div className="row">
            <button type="button" className="btn-ghost" onClick={copyLink}>
              {copied ? "Copied" : "Copy link"}
            </button>
            <a className="btn-ghost" href={url}>
              Open it
            </a>
          </div>
        </div>
      )}

      {error && <div className="notice">{error}</div>}
    </main>
  );
}
