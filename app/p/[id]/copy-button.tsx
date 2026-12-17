"use client";

import { useState } from "react";

export function CopyButton({ text, label = "Copy text" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable; text is still selectable on the page */
    }
  }

  return (
    <button type="button" className="btn-ghost" onClick={copy}>
      {copied ? "Copied" : label}
    </button>
  );
}
