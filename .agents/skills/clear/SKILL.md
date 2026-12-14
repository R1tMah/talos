---
name: clear
description: >-
  Clear the current chat and start a fresh empty Antigravity conversation in the
  same project (like Claude's /clear command). Use when the user invokes /clear
  or asks to clear, reset, or start a fresh chat/conversation.
---

# Clear Chat (`/clear`)

Starts a fresh conversation in the same project via Antigravity's local
`ConversationService` and archives (or deletes, if explicitly requested) the
current conversation.

> [!NOTE]
> `ConversationService` runs on localhost (`$ANTIGRAVITY_LS_ADDRESS`). Try the
> command in the sandbox first; if blocked (`"Port ... not allowed for HTTP"` /
> connection refused / 403), rerun only that `curl` command with
> `BypassSandbox: true`.

## Steps

1. **Create a fresh conversation** (always do this *before* archiving or
   deleting `$ANTIGRAVITY_CONVERSATION_ID`):
   - If `$ANTIGRAVITY_PROJECT_ID` is set, include `"projectId"` so the new chat
     stays in the same workspace project.
   - If the user passed a follow-up prompt after `/clear` (e.g. `/clear now work on X`),
     include `"prompt": [{"text": "<follow-up>"}]`; otherwise omit `prompt` so
     the new conversation starts completely empty and idle.

   ```bash
   curl -sS -X POST \
     "http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation" \
     -H "Content-Type: application/json" \
     -H "Connect-Protocol-Version: 1" \
     -H "x-antigravity-csrf-token: $ANTIGRAVITY_CSRF_TOKEN" \
     -d '{"projectId": "'"$ANTIGRAVITY_PROJECT_ID"'"}'
   ```

   Extract `conversation.id` from the JSON response.

2. **Archive the current conversation** (safe default so nothing crashes mid-turn
   and history remains recoverable; only call `DeleteConversation` instead if
   the user explicitly asked to permanently delete this chat):

   ```bash
   curl -sS -X POST \
     "http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/UpdateConversation" \
     -H "Content-Type: application/json" \
     -H "Connect-Protocol-Version: 1" \
     -H "x-antigravity-csrf-token: $ANTIGRAVITY_CSRF_TOKEN" \
     -d '{"conversationId": "'"$ANTIGRAVITY_CONVERSATION_ID"'", "annotations": {"archived": true}}'
   ```

3. **Hand off to the user:** Reply with a direct link to the new conversation:
   `[Open fresh chat](conversation://<new-conversation-id>)`
   (Note: Antigravity cannot auto-switch your active UI tab via API—clicking
   the link opens the fresh chat immediately, or `Cmd+N` / New Chat also opens
   a blank conversation.)
