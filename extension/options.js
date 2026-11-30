// Options: the TALOS address and the token, saved in chrome.storage.local. No network calls.

import { DEFAULT_BASE, normalizeBase, validToken } from "./settings.js";

const $ = (id) => document.getElementById(id);

async function init() {
  const stored = await chrome.storage.local.get(["base", "token"]);
  $("base").value = stored.base && stored.base !== DEFAULT_BASE ? stored.base : "";
  $("token").value = stored.token || "";

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const base = normalizeBase($("base").value);
    const token = $("token").value.trim();
    if (!base) {
      $("status").textContent = "The address must start with https:// (or be http://localhost).";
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
