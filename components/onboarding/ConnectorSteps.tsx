"use client";

import { useEffect, useState } from "react";

/**
 * How to add Talos to Claude or Gemini as a connector: the URL to paste, each app's short path
 * to it, and a first message to try. The connector signs in with OAuth, so the URL has no token.
 */
export function ConnectorSteps() {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => setUrl(`${location.origin}/api/mcp`), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <div className="ob-url">
        <code>{url}</code>
        <button type="button" className="btn btn-sm" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <span className="label">Claude</span>
      <ol className="ob-app-steps">
        <li>Settings → Connectors → Add custom connector.</li>
        <li>Name it Talos, paste the URL, then Add.</li>
        <li>Tap Connect and sign in to Talos.</li>
      </ol>
      <span className="label">Gemini (on the web)</span>
      <ol className="ob-app-steps">
        <li>Settings → Connected Apps → Custom apps → Add.</li>
        <li>Paste the URL, then sign in to Talos.</li>
      </ol>
      <p className="ob-note">
        Then say: <b>&ldquo;log my weight 168&rdquo;</b>
      </p>
    </>
  );
}
