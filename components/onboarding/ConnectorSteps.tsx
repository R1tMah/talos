"use client";

import { useEffect, useState } from "react";
import { useAiOff } from "@/lib/ai/useAiOff";
import { claudeConnectorLink } from "@/lib/onboarding/claudeConnectorLink";

// Claude supports ?modal=add-custom-connector&connectorName=...&connectorUrl=... to open the
// Add custom connector modal pre-filled; Gemini doesn't document a prefill URL, so each
// button still copies the MCP URL as a fallback / for pasting in Gemini.
const geminiHref = "https://gemini.google.com/apps";

/**
 * How to add Talos to Claude or Gemini as a connector: the URL to paste, a button per app,
 * each app's short path to it, and a first message to try. The connector signs in with
 * OAuth, so the URL has no token. Not while the owner has the user's AI off: the connector
 * refuses them, so it says so instead.
 */
export function ConnectorSteps() {
  const aiOff = useAiOff() === true;
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState<"url" | "claude" | "gemini" | "failed" | null>(null);

  useEffect(() => setUrl(`${location.origin}/api/mcp`), []);

  // Started inside the tap, as Safari requires for the clipboard; the link opens either way.
  const copy = (what: "url" | "claude" | "gemini") =>
    navigator.clipboard.writeText(url).then(
      () => setCopied(what),
      () => setCopied("failed"),
    );

  if (aiOff) return <p className="ob-note">Connecting Claude or Gemini is off for this account. Log in Talos instead.</p>;

  return (
    <>
      <div className="ob-url">
        <code>{url}</code>
        <button type="button" className="btn btn-sm" onClick={() => copy("url")}>
          {copied === "url" ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="ob-open">
        {[
          { key: "claude" as const, label: "Open in Claude", href: claudeConnectorLink(url) },
          { key: "gemini" as const, label: "Open in Gemini", href: geminiHref },
        ].map((a) => (
          <a key={a.key} className="btn btn-block" href={a.href} target="_blank" rel="noopener noreferrer" onClick={() => copy(a.key)}>
            {a.label}
          </a>
        ))}
      </div>
      {(copied === "claude" || copied === "gemini") && (
        <p className="ob-note" role="status">
          {copied === "claude"
            ? "Opened Claude with Talos pre-filled (URL also copied)."
            : "URL copied. Paste it in Gemini."}
        </p>
      )}
      {copied === "failed" && (
        <p className="ob-error" role="alert">
          Couldn&rsquo;t copy the URL. Copy it from the box above.
        </p>
      )}
      <span className="label">Claude</span>
      <ol className="ob-app-steps">
        <li>Tap <b>Open in Claude</b> to open <b>Add custom connector</b> with Talos and the URL filled in (or Customize → Connectors → + Add → Add custom connector).</li>
        <li>Check the name says Talos, tap <b>Add</b>, then <b>Connect</b> and sign in to Talos.</li>
      </ol>
      <span className="label">Gemini (on the web)</span>
      <ol className="ob-app-steps">
        <li>Settings → Connected Apps → Custom apps → Add a custom app.</li>
        <li>Paste the URL, then Next, and sign in to Talos.</li>
      </ol>
      <p className="ob-note">Gemini custom apps need a personal Google account in the US, 18 or over.</p>
      <p className="ob-note">
        Then say: <b>&ldquo;log my weight 168&rdquo;</b>
      </p>
    </>
  );
}
