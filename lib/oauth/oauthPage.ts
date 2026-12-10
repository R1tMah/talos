const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A plain HTML page in the app's colours, for answers that issue nothing (errors, someone else's TALOS). */
export function oauthPage(title: string, message: string, status: number): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · TALOS</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:linear-gradient(180deg,#3d1a78 0%,#1d1345 55%,#0f0b20 100%);color:#c9cdd6}
main{max-width:360px;margin:24px;padding:24px;border-radius:16px;background:#1a1535}h1{font-size:18px;color:#fff;margin:0 0 8px}p{margin:0;line-height:1.5}</style></head>
<body><main><h1>${escape(title)}</h1><p>${escape(message)}</p></main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
