"use client";

import { useState } from "react";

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

    // Optional fields are sent as numbers, or omitted entirely when left blank.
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
        setError(data?.error ? `Error: ${data.error}` : "Failed to create paste.");
      } else {
        setUrl(data.url);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be unavailable; ignore */
    }
  }

  return (
    <main>
      <h1>Pastebin Lite</h1>
      <p className="sub">Paste some text, get a shareable link. Add an optional expiry or view limit.</p>

      <form onSubmit={onSubmit}>
        <label htmlFor="content">Content</label>
        <textarea
          id="content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Paste your text here…"
          required
        />

        <div className="row">
          <div>
            <label htmlFor="ttl">TTL (seconds, optional)</label>
            <input
              id="ttl"
              type="number"
              min={1}
              step={1}
              value={ttl}
              onChange={(e) => setTtl(e.target.value)}
              placeholder="e.g. 3600"
            />
          </div>
          <div>
            <label htmlFor="maxViews">Max views (optional)</label>
            <input
              id="maxViews"
              type="number"
              min={1}
              step={1}
              value={maxViews}
              onChange={(e) => setMaxViews(e.target.value)}
              placeholder="e.g. 5"
            />
          </div>
        </div>

        <button type="submit" disabled={loading || content.trim() === ""}>
          {loading ? "Creating…" : "Create paste"}
        </button>
      </form>

      {url && (
        <div className="result">
          <div style={{ marginBottom: 8 }}>Your paste is live:</div>
          {/* Plain <a>, not <Link>: Next's prefetch would otherwise consume views. */}
          <a href={url}>{url}</a>
          <div>
            <button type="button" onClick={copy} style={{ marginTop: 14 }}>
              {copied ? "Copied!" : "Copy link"}
            </button>
          </div>
        </div>
      )}

      {error && <div className="error">{error}</div>}
    </main>
  );
}
