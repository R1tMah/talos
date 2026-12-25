// The popup: reads the active tab once (only because the owner clicked the icon), shows an
// editable preview, and sends it to TALOS only when a save button is pressed. No analytics,
// no other calls, and nothing is logged. A saved job is left for background.js, which attaches
// the next resume PDF downloaded to it when Options' "Attach resumes" is on.

import { extractJob, isLinkedIn, isReadablePage, MAX_DESCRIPTION } from "./extract.js";
import { resumeMode, resumeNote, targetFrom } from "./resumeWatch.js";
import { DEFAULT_BASE, normalizeBase, validToken } from "./settings.js";

const $ = (id) => document.getElementById(id);
const UNDO_SECONDS = 10;

let settings = { base: DEFAULT_BASE, token: "" };
let undoTimer = null;

/**
 * Runs in the page (chrome.scripting.executeScript), so it must not use anything outside
 * itself. It only gathers raw inputs; extract.js decides the fields in the popup.
 */
function gatherPage() {
  const jsonLd = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
    .slice(0, 20)
    .map((s) => (s.textContent || "").slice(0, 500000));
  const selection = window.getSelection ? String(window.getSelection()) : "";
  // With a selection, the page text isn't read at all.
  if (selection.trim()) return { url: location.href, title: document.title, jsonLd, selection, mainText: "" };
  const main = document.querySelector('main, [role="main"], article');
  const mainText = main && (main.innerText || "").trim() ? main.innerText : document.body ? document.body.innerText : "";
  // Leading space dropped before the cut, so the 50,001st character is real text.
  return { url: location.href, title: document.title, jsonLd, selection: "", mainText: (mainText || "").trimStart().slice(0, 50001) };
}

function message(text, isError = false) {
  const m = $("message");
  m.textContent = text;
  m.className = isError ? "error" : "";
  m.hidden = !text;
}

function updateCount() {
  const n = $("description").value.length;
  const note = $("description").dataset.cut === "1" ? ` The page text was cut at ${MAX_DESCRIPTION.toLocaleString()} characters.` : "";
  const source = { selection: " (your selection)", posting: " (from the posting)" }[$("description").dataset.source] ?? " (page text)";
  $("count").textContent = `${n.toLocaleString()} characters${source}.${note}`;
}

function fill(fields) {
  $("company").value = fields.company;
  $("role").value = fields.role;
  $("url").value = fields.url;
  $("location").value = fields.location ?? "";
  $("employmentType").value = fields.employmentType ?? "";
  $("description").value = fields.description;
  $("description").dataset.cut = fields.cut ? "1" : "";
  $("description").dataset.source = fields.descriptionSource;
  updateCount();
  $("card").hidden = false;
}

/** While a request runs, nothing in the card can change, so the answer matches what was sent. */
function setBusy(busy) {
  for (const id of ["toApply", "applied", "primary", "secondary", "company", "role", "url", "location", "employmentType", "description", "reminder", "pickItem", "existingItem"]) $(id).disabled = busy;
}

const pickingExisting = () => !$("itemPick").hidden;

/** What the owner sees in the preview, exactly, and the to-apply item it goes onto, if one is picked. */
function card() {
  return {
    company: $("company").value,
    role: $("role").value,
    url: $("url").value,
    job_description: $("description").value,
    location: $("location").value,
    employment_type: $("employmentType").value,
    reminder_date: $("reminder").value || null,
    to_apply_id: pickingExisting() ? $("existingItem").value || null : null,
  };
}

let openItems = [];

/** Switches between a new job and one of the owner's open to-apply items, read from TALOS on this click only. */
async function toggleExisting() {
  if (pickingExisting()) {
    $("itemPick").hidden = true;
    $("pickItem").textContent = "Save onto an existing to-apply item";
    return;
  }
  message("");
  setBusy(true);
  let out;
  try {
    out = await post("to-apply", {});
  } catch {
    out = null;
  }
  setBusy(false);
  if (out && out.http === 401) return message("Token missing or revoked. Connect the extension again in TALOS Settings > Integrations > Chrome add-on.", true);
  const list = out && out.data.status === "ok" && Array.isArray(out.data.items) ? out.data.items : null;
  if (!list) return message(out && out.data.error ? out.data.error : "Couldn't load your to-apply list. Try again.", true);
  if (!list.length) return message("Your to-apply list in TALOS is empty.", true);
  openItems = list;
  $("existingItem").replaceChildren(
    new Option("Pick a to-apply item", ""),
    ...list.map((i) => new Option(`${i.company}, ${i.position}`, i.id)),
  );
  $("itemPick").hidden = false;
  $("pickItem").textContent = "Save as a new job instead";
}

/** A picked item names the job: its company and role fill the card, so the preview says where the save goes. */
function usePicked() {
  const item = openItems.find((i) => i.id === $("existingItem").value);
  if (!item) return;
  $("company").value = item.company;
  $("role").value = item.position;
}

/** The only network call: POST to the owner's TALOS. Called from button handlers only. */
async function post(path, body) {
  const res = await fetch(`${settings.base}/api/extension/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${settings.token}` },
    body: JSON.stringify(body),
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

function showResult(text, { isError = false, primary = null, secondary = null } = {}) {
  $("card").hidden = true;
  $("result").hidden = false;
  $("resultText").textContent = text;
  $("resultText").className = isError ? "error" : "";
  for (const [id, b] of [["primary", primary], ["secondary", secondary]]) {
    const el = $(id);
    el.hidden = !b;
    el.disabled = false;
    el.textContent = b ? b.label : "";
    el.onclick = b ? b.run : null;
  }
}

const backToCard = { label: "Back", run: () => ((($("result").hidden = true), ($("card").hidden = false))) };
const what = (row) => `${row.kind === "application" ? "application" : "to-apply item"}: ${row.company}, ${row.role}`;

/** Set in init from Options' "Attach resumes": what happens to the next PDF download. */
let RESUME_NOTE = "";
const withNote = (text) => [text, RESUME_NOTE].filter(Boolean).join(" ");

/** The job the next resume PDF goes to (background.js), when Attach resumes is on. */
const rememberJob = (row) => chrome.storage.local.set({ resumeTarget: targetFrom(row, Date.now()) });

const UNKNOWN = "TALOS didn't answer clearly, so it isn't known whether this was saved. Reload TALOS to check before trying again (a second try will say \"already saved\" if it was).";

/**
 * Saves the card. extra: { confirm_replace_reminder } or { update_existing_description }.
 * A follow-up (Replace, Update its description) sends `shown`: exactly what the first press
 * sent, so the answer always matches the question the owner saw.
 */
async function save(action, extra = {}, shown = null) {
  const c = shown || card();
  if (!c.company.trim() || !c.role.trim()) {
    message("Fill in organization and role.", true);
    return;
  }
  if (!shown && pickingExisting() && !c.to_apply_id) {
    message("Pick a to-apply item, or save as a new job.", true);
    return;
  }
  message("");
  setBusy(true);
  let out;
  try {
    out = await post("capture", { action, ...c, ...extra });
  } catch {
    setBusy(false);
    // The request may have reached TALOS before the connection dropped: don't claim either way.
    showResult(UNKNOWN, { isError: true, primary: backToCard });
    return;
  }
  setBusy(false);
  const { http, data } = out;
  if (http === 401) return showResult("Token missing or revoked. Connect the extension again in TALOS Settings > Integrations > Chrome add-on.", { isError: true, primary: { label: "Options", run: () => chrome.runtime.openOptionsPage() } });

  switch (data.status) {
    case "unchanged":
      await rememberJob(data.row);
      return showResult(withNote(`Nothing new to add: your to-apply item ${data.row.company}, ${data.row.role} already has this link and description.${data.reminder === "not_set" ? " It already has a different reminder; change it in TALOS." : ""}`), { secondary: { label: "Close", run: () => window.close() } });
    case "saved": {
      const notes = [];
      if (data.description_kept) notes.push("The description already saved on the to-apply item was kept.");
      if (data.reminder === "set") notes.push("Reminder set.");
      if (data.reminder === "replaced") notes.push("Reminder moved to the new date.");
      if (data.reminder === "not_set") notes.push("It already has a different reminder; change it in TALOS.");
      if (data.details === "not_saved") notes.push("The location and employment type weren't saved; add them in TALOS.");
      const head = action === "applied" ? (data.from_to_apply ? "Moved to applied" : "Saved as applied") : c.to_apply_id ? "Saved onto your to-apply item" : "Added to to-apply";
      await rememberJob(data.row);
      return savedWithUndo(withNote([`${head}: ${data.row.company}, ${data.row.role}.`, ...notes].join(" ")), data.action_id);
    }
    case "updated":
      await rememberJob(data.row);
      return savedWithUndo(withNote(`Description updated on the ${what(data.row)}.`), data.action_id);
    case "exists": {
      const offer = c.job_description.trim()
        ? {
            label: data.has_description ? "Replace its description" : "Add this description",
            run: () => save(action, { update_existing_description: { id: data.row.id, description_version: data.description_version } }, c),
          }
        : null;
      const note = data.reminder_not_set ? " The reminder date wasn't set; set it in TALOS." : "";
      await rememberJob(data.row);
      const how = data.match === "exact" ? " (same link)" : data.match === "possible" ? " (same organization and role)" : "";
      return showResult(withNote(`Already saved as an ${what(data.row)}${how}. Nothing new was created.${note}`), { primary: offer, secondary: { label: "Close", run: () => window.close() } });
    }
    case "confirm_reminder":
      return showResult(`This job already has a reminder for ${data.existing.due_date ?? "no date"}. Replace it with ${c.reminder_date}?`, {
        // Both answers are bound to the to-apply item the question was about: if it's gone, nothing is written.
        primary: {
          label: "Replace",
          run: () => save(action, { confirm_replace_reminder: { id: data.existing.id, due_date: data.existing.due_date ?? null }, expected_to_apply_id: data.to_apply_id }, c),
        },
        // Save without touching the reminder: the same card, no date.
        secondary: { label: "Keep current reminder", run: () => save(action, { expected_to_apply_id: data.to_apply_id }, { ...c, reminder_date: null }) },
      });
    case "invalid":
    case "changed":
    case "refused":
    case "error":
      // TALOS's own answers: its database step is all-or-nothing, so nothing was saved.
      return showResult(data.error || "Nothing was saved.", { isError: true, primary: backToCard });
    default:
      // No recognisable answer (a gateway timeout page, say): the save may still have happened.
      return showResult(UNKNOWN, { isError: true, primary: backToCard });
  }
}

function savedWithUndo(text, actionId) {
  let left = UNDO_SECONDS;
  const label = () => `Undo (${left})`;
  showResult(text, actionId ? { primary: { label: label(), run: () => undo(actionId) } } : {});
  clearInterval(undoTimer);
  if (!actionId) return;
  undoTimer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(undoTimer);
      $("primary").hidden = true;
    } else {
      $("primary").textContent = label();
    }
  }, 1000);
}

async function undo(actionId) {
  clearInterval(undoTimer);
  setBusy(true);
  let out;
  try {
    out = await post("undo", { action_id: actionId });
  } catch {
    setBusy(false);
    return showResult(UNDO_UNKNOWN, { isError: true });
  }
  setBusy(false);
  const s = out.data.status;
  if (s === "undone" || s === "already_undone") {
    await chrome.storage.local.remove("resumeTarget");
    return showResult("Undone.", { primary: backToCard });
  }
  // TALOS's own refusals: nothing was undone.
  if (s === "conflict" || s === "refused" || s === "not_found" || s === "invalid") return showResult(out.data.error || "Couldn't undo. Undo it in TALOS instead.", { isError: true });
  // Anything else (a lost reply, a gateway page): the undo may still have happened.
  return showResult(UNDO_UNKNOWN, { isError: true });
}

const UNDO_UNKNOWN = "It isn't known whether this was undone. Reload TALOS to check.";

async function init() {
  $("options").addEventListener("click", () => chrome.runtime.openOptionsPage());
  $("description").addEventListener("input", updateCount);
  $("toApply").addEventListener("click", () => save("to_apply"));
  $("applied").addEventListener("click", () => save("applied"));
  $("pickItem").addEventListener("click", toggleExisting);
  $("existingItem").addEventListener("change", usePicked);

  const stored = await chrome.storage.local.get(["base", "token", "resumeWatch"]);
  settings = { base: normalizeBase(stored.base) || DEFAULT_BASE, token: String(stored.token || "").trim() };
  RESUME_NOTE = resumeNote(resumeMode(stored.resumeWatch));

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = (tab && tab.url) || "";
  if (isLinkedIn(url)) {
    for (const id of ["toApply", "applied"]) $(id).disabled = true;
    message("LinkedIn isn't supported: its terms don't allow extensions to read its pages. Paste this job into TALOS by hand.", true);
    return;
  }
  if (!tab || !isReadablePage(url)) {
    message("Open a job posting, then click the extension.", true);
    return;
  }

  let fields;
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: gatherPage });
    fields = extractJob(res && res.result ? res.result : { url });
  } catch {
    fields = extractJob({ url });
    message("Couldn't read this page. Fill in the fields yourself.", true);
  }
  fill(fields);

  if (!validToken(settings.token)) {
    for (const id of ["toApply", "applied", "pickItem"]) $(id).disabled = true;
    message("Connect the extension first: in TALOS, Settings > Integrations > Chrome add-on, click Connect extension.", true);
  }
}

init();
