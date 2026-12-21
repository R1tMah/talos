// The resume hand-off. When the popup saves a job, it leaves that job here (resumeTarget in
// chrome.storage.local). The next PDF downloaded from Overleaf within two hours is fetched again
// from Overleaf (an extension can't read the Downloads folder) and attached to that job in TALOS.
// One resume per save: the target is used up by the first attach.
//
// Only Overleaf PDFs are looked at; any other download is ignored without being read. Nothing
// is logged. A notification says what happened, with Undo after an attach.

import { normalizeBase, validToken, DEFAULT_BASE } from "./settings.js";
import { liveTarget, looksLikePdf, MAX_PDF_BYTES, overleafPdfUrl, resumeEndpoint } from "./resumeWatch.js";
import { handleExternal } from "./connect.js";

let busy = false;

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  handleExternal(message, sender, chrome.storage.local, chrome.runtime.getManifest().version).then(sendResponse, () => sendResponse({ ok: false, error: "storage" }));
  return true;
});

chrome.downloads.onChanged.addListener((delta) => {
  if (!delta.state || delta.state.current !== "complete" || busy) return;
  busy = true;
  attachFrom(delta.id).finally(() => {
    busy = false;
  });
});

chrome.notifications.onButtonClicked.addListener(async (notificationId) => {
  const stored = await chrome.storage.session.get(notificationId);
  const actionId = stored[notificationId];
  if (!actionId) return;
  await chrome.storage.session.remove(notificationId);
  chrome.notifications.clear(notificationId);
  const s = await settings();
  let out;
  try {
    out = await post(s, `${s.base}/api/extension/undo`, "application/json", JSON.stringify({ action_id: actionId }));
  } catch {
    return notify("It isn't known whether the resume was removed. Check the job in TALOS.");
  }
  const st = out.data.status;
  if (st === "undone" || st === "already_undone") return notify("Resume removed from the job.");
  if (st === "conflict" || st === "refused" || st === "not_found" || st === "invalid") return notify(out.data.error || "Couldn't undo. Remove it in TALOS instead.");
  return notify("It isn't known whether the resume was removed. Check the job in TALOS.");
});

async function settings() {
  const stored = await chrome.storage.local.get(["base", "token"]);
  return { base: normalizeBase(stored.base) || DEFAULT_BASE, token: String(stored.token || "").trim() };
}

async function attachFrom(downloadId) {
  const [item] = await chrome.downloads.search({ id: downloadId });
  const pdfUrl = overleafPdfUrl(item);
  if (!pdfUrl) return;
  const { resumeTarget } = await chrome.storage.local.get("resumeTarget");
  const target = liveTarget(resumeTarget, Date.now());
  if (!target) return;
  const job = `${target.company}, ${target.role}`;
  const s = await settings();
  if (!validToken(s.token)) return notify("Connect the extension in TALOS (Settings > Integrations > Chrome add-on) to attach resumes.");

  let pdf;
  try {
    pdf = await fetchPdf(pdfUrl);
  } catch {
    pdf = null;
  }
  // The job stays waiting, so downloading again can still attach it.
  if (!pdf) return notify(`Couldn't get that PDF from Overleaf, so nothing was attached to ${job}. Download it again, or attach it in TALOS.`);
  if (pdf.length > MAX_PDF_BYTES) return notify(`That PDF is over 5 MB, so it wasn't attached to ${job}.`);

  // Used up before sending, so two downloads can't both attach to it.
  await chrome.storage.local.remove("resumeTarget");
  let out;
  try {
    out = await post(s, resumeEndpoint(s.base, target), "application/pdf", pdf);
  } catch {
    return notify(`It isn't known whether the resume was attached to ${job}. Check it in TALOS.`);
  }
  const { http, data } = out;
  if (http === 401) return notify("Token missing or revoked. Connect the extension again in TALOS Settings > Integrations > Chrome add-on.");
  switch (data.status) {
    case "saved":
      return notify(`Resume attached to ${job}${data.pdf_name ? ` as ${data.pdf_name}` : ""}.`, data.action_id || null);
    case "invalid":
    case "changed":
    case "error":
      return notify(data.error || `The resume wasn't attached to ${job}.`);
    default:
      return notify(`It isn't known whether the resume was attached to ${job}. Check it in TALOS.`);
  }
}

/** The download again, from Overleaf, signed in as the owner. Only ever called with an Overleaf address. */
async function fetchPdf(url) {
  const res = await fetch(url, { credentials: "include", cache: "no-store" });
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  return looksLikePdf(bytes) ? bytes : null;
}

/** A call to the owner's TALOS. */
async function post(s, url, type, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": type, authorization: `Bearer ${s.token}` },
    body,
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { http: res.status, data };
}

async function notify(message, undoActionId = null) {
  const id = await chrome.notifications.create({
    type: "basic",
    iconUrl: "icon128.png",
    title: "TALOS",
    message,
    ...(undoActionId ? { buttons: [{ title: "Undo" }] } : {}),
  });
  if (undoActionId) await chrome.storage.session.set({ [id]: undoActionId });
}
