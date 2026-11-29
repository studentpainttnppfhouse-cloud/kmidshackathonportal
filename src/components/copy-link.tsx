"use client";

import { useState } from "react";

/** A link with a Copy button. */
export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="hs-input min-w-0 flex-1 font-mono text-xs" aria-label="Permanent link" />
      <button
        type="button"
        className="hs-btn hs-btn-secondary px-3 py-1.5 text-xs"
        onClick={() => {
          void navigator.clipboard?.writeText(url).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
