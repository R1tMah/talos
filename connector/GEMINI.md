# Connecting Gemini to TALOS

The Gemini app connects through OAuth: it registers itself, then asks you to approve it
in TALOS. Claude keeps using its `?token=` URL; nothing about it changes.

Whoever approves connects their own TALOS account: the approval page names it (its email). A
paused account (Settings > People) can't approve, and its connected apps stop working.

## Steps

1. On a computer, open gemini.google.com, signed in with a personal Google account (work
   and school accounts can't add custom apps).
2. Settings → Connected Apps → under **Custom apps**, **Add a custom app**.
3. For the MCP server URL, paste the bare URL, with no token:

   ```
   https://<your TALOS host>/api/mcp
   ```

4. Leave **Advanced features** alone: TALOS supports Dynamic Client Registration, so no
   client id or secret is needed. Click **Next**.
5. A TALOS tab opens. Sign in if asked, then press **Allow** on "Allow Gemini to use your
   TALOS tools?".
6. Back in Gemini, the TALOS tools are listed. It then works in the Gemini mobile app too.

## Good to know

- Access tokens last an hour and refresh for 90 days; after that, approve again.
- To cut off every Gemini (and OAuth) session at once, change `TALOS_MCP_TOKEN`, then
  update Claude's connector URL with the new token. There's no way to revoke one session alone.
- How it works: `lib/oauth/`, and the "Claude connector (MCP)" section of About.
