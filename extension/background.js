// The resume hand-off. When the popup saves a job, it leaves that job here (resumeTarget in
// chrome.storage.local). With "Attach resumes" on (resumeWatch, in Options), the next PDF
// downloaded within two hours is fetched again from where it came from (an extension can't read
// the Downloads folder) and attached to that job in TALOS. One resume per save: the target is
// used up by the first attach.
//
// Off, nothing is looked at. "Overleaf downloads" looks only at Overleaf PDFs, fetched with the
// Overleaf sign-in, as before 0.4.2. "Any PDF download" also fetches other sites' PDFs, never
// with cookies. Any other download is ignored without being read. Nothing is logged. A
// notification says what happened, with Undo after an attach.

import { normalizeBase, validToken, DEFAULT_BASE } from "./settings.js";
import { jobPageUrl, liveTarget, looksLikePdf, MAX_PDF_BYTES, modeOnInstall, notificationAction, resumeEndpoint, resumeMode, resumeSource } from "./resumeWatch.js";
import { handleExternal } from "./connect.js";

let busy = false;

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  handleExternal(message, sender, chrome.storage.local, chrome.runtime.getManifest().version).then(sendResponse, () => sendResponse({ ok: false, error: "storage" }));
  return true;
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const { resumeWatch } = await chrome.storage.local.get("resumeWatch");
  const mode = modeOnInstall(reason, resumeWatch);
  if (mode) await chrome.storage.local.set({ resumeWatch: mode });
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
  const action = notificationAction(stored[notificationId]);
  if (!action) return;
  await chrome.storage.session.remove(notificationId);
  chrome.notifications.clear(notificationId);
  if (action.open) return void chrome.tabs.create({ url: action.open });
  const actionId = action.undo;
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
  const { resumeTarget, resumeWatch } = await chrome.storage.local.get(["resumeTarget", "resumeWatch"]);
  const mode = resumeMode(resumeWatch);
  if (mode === "off") return;
  const [item] = await chrome.downloads.search({ id: downloadId });
  const source = resumeSource(item, mode);
  if (!source) return;
  const target = liveTarget(resumeTarget, Date.now());
  if (!target) return;
  const job = `${target.company}, ${target.role}`;
  const s = await settings();
  if (!validToken(s.token)) return notify("Connect the extension in TALOS (Settings > Integrations > Chrome add-on) to attach resumes.");

  // The job stays waiting in each case below, so downloading again can still attach it.
  const attachInTalos = { open: jobPageUrl(s.base, target) };
  if (source.kind === "unreadable") return notify(`The add-on can't read that PDF, so nothing was attached to ${job}. Attach it on the job's page in TALOS.`, attachInTalos);
  let pdf;
  try {
    pdf = await fetchPdf(source);
  } catch {
    pdf = null;
  }
  if (!pdf && source.kind === "overleaf") return notify(`Couldn't get that PDF from Overleaf, so nothing was attached to ${job}. Download it again, or attach it in TALOS.`);
  if (!pdf) return notify(`${source.from} doesn't let the add-on read that PDF, so nothing was attached to ${job}. Attach it on the job's page in TALOS.`, attachInTalos);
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
      return notify(`Resume attached to ${job}${data.pdf_name ? ` as ${data.pdf_name}` : ""}.`, data.action_id ? { undo: data.action_id } : null);
    case "invalid":
    case "changed":
    case "error":
      return notify(data.error || `The resume wasn't attached to ${job}.`);
    default:
      return notify(`It isn't known whether the resume was attached to ${job}. Check it in TALOS.`);
  }
}

/** The download again: from Overleaf signed in as the owner, from anywhere else without cookies. */
async function fetchPdf(source) {
  const res = await fetch(source.url, { credentials: source.kind === "overleaf" ? "include" : "omit", cache: "no-store" });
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

/** button: { undo: action id } or { open: a TALOS page }. */
async function notify(message, button = null) {
  const id = await chrome.notifications.create({
    type: "basic",
    iconUrl: "icon128.png",
    title: "TALOS",
    message,
    ...(button ? { buttons: [{ title: button.undo ? "Undo" : "Open in TALOS" }] } : {}),
  });
  // Undo is stored as the bare action id, as before 0.4.2.
  if (button) await chrome.storage.session.set({ [id]: button.undo ?? { open: button.open } });
}
