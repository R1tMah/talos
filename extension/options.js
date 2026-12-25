// Options: the TALOS address and the token, saved in chrome.storage.local, either by TALOS's
// Connect extension button (connect.js) or pasted here; and Attach resumes (resumeWatch). No
// network calls.

import { resumeMode } from "./resumeWatch.js";
import { DEFAULT_BASE, normalizeBase, validToken } from "./settings.js";

const $ = (id) => document.getElementById(id);

async function show() {
  const stored = await chrome.storage.local.get(["base", "token", "resumeWatch"]);
  const mode = resumeMode(stored.resumeWatch);
  for (const r of document.querySelectorAll('input[name="resumeWatch"]')) r.checked = r.value === mode;
  const connected = validToken(stored.token);
  $("connected").hidden = !connected;
  $("connectedTo").textContent = connected ? `Connected to ${normalizeBase(stored.base) || DEFAULT_BASE}` : "";
  $("base").value = stored.base && stored.base !== DEFAULT_BASE ? stored.base : "";
  $("token").value = stored.token || "";
}

async function init() {
  await show();
  // A Connect from TALOS while this page is open shows up without a reload.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.token || changes.base || changes.resumeWatch)) show();
  });

  $("resumeWatch").addEventListener("change", async (e) => {
    await chrome.storage.local.set({ resumeWatch: resumeMode(e.target.value) });
    $("resumeStatus").textContent = "Saved.";
  });

  $("disconnect").addEventListener("click", async () => {
    await chrome.storage.local.remove("token");
    $("status").textContent = "Disconnected.";
  });

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const base = normalizeBase($("base").value);
    const token = $("token").value.trim();
    if (!base) {
      $("status").textContent = "Use https://t4l0s.vercel.app, https://talos-staging.vercel.app or http://localhost:3000.";
      return;
    }
    if (token && !validToken(token)) {
      $("status").textContent = "That doesn't look like a TALOS extension token (talos_ext_ and 64 characters).";
      return;
    }
    await chrome.storage.local.set({ base, token });
    $("status").textContent = token ? "Saved." : "Saved. Add a token before saving jobs.";
  });
}

init();
