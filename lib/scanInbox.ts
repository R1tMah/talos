import { classify } from "@/lib/agent/inbox";
import { AiOffError } from "@/lib/claude/AiOffError";
import { isClaudeRefused } from "@/lib/claude/isClaudeRefused";
import type { OverCapError } from "@/lib/claude/OverCapError";
import { googleAccountFor } from "@/lib/google/googleAccountFor";
import { NeedsReadAccess, readMail, searchMail } from "@/lib/google/gmail";
import { canReadMail } from "@/lib/google/calendar";
import { inboxQuery, matchApplication, proposal, type AppRow } from "@/lib/inbox";

const PER_SCAN = 25; // new emails classified per run; any more wait for the next one
const OVERLAP_MS = 30 * 60_000; // re-search the last half hour: mail can land late; seen ids are skipped

export type ScanOutcome = { status: number; body: Record<string, unknown> };

/**
 * One user's Inbox scan: finds application emails that arrived since their last scan, has
 * Claude label each new one, and saves a pending update for each that would change their
 * Applications. Nothing in Applications changes here; the user confirms each one in the banner.
 *
 * Nothing is ever sent, labeled or deleted: Gmail is searched and read, never written.
 *
 * The caller has checked their Google switch. It runs as the service role on their behalf
 * (google_auth and the scan's bookkeeping aren't writable from a session), so every read and
 * update names the user and inserts default to them. `cron`: skip when their scan is off, and
 * a failure is a 500 rather than a 502.
 */
export async function scanInbox(userId: string, cron: boolean): Promise<ScanOutcome> {
  const acct = googleAccountFor(userId);
  const admin = acct.admin;
  const [state, google] = await Promise.all([
    admin.from("inbox_scan").select("*").eq("user_id", userId).single(),
    admin.from("google_auth").select("scope").eq("user_id", userId).maybeSingle(),
  ]);
  if (state.error) return { status: 500, body: { error: "couldn't read the scan settings" } };
  // On only after the user's own tap on "Scan my inbox" (opted_in_at): the switch defaults to
  // enabled at sign-up and connecting Google grants mail reading, neither of which is a yes.
  if (!state.data.enabled || !state.data.opted_in_at) {
    return cron ? { status: 200, body: { scanned: 0, why: "off" } } : { status: 409, body: { error: "Turn on Scan my inbox first." } };
  }
  const fail = async (message: string, status = 200): Promise<ScanOutcome> => {
    await admin.from("inbox_scan").update({ last_error: message.slice(0, 300) }).eq("user_id", userId);
    return { status, body: { error: message } };
  };
  if (!google.data) return fail("Google isn't connected.");
  if (!canReadMail(google.data.scope)) return fail(new NeedsReadAccess().message);

  const started = new Date();
  const since = new Date(Math.max(
    new Date(state.data.started_at).getTime(),
    state.data.last_scanned_at ? new Date(state.data.last_scanned_at).getTime() - OVERLAP_MS : 0,
  ));

  try {
    const ids = await searchMail(acct, inboxQuery(since), 100);
    const seen = ids.length
      ? new Set(((await admin.from("inbox_messages").select("message_id").eq("user_id", userId).in("message_id", ids)).data ?? []).map((r) => r.message_id))
      : new Set<string>();
    const fresh = ids.filter((id) => !seen.has(id));
    const batch = fresh.slice(-PER_SCAN).reverse(); // oldest first, so updates arrive in order

    const apps = ((await admin.from("applications").select("id, company, position, status, applied_date").eq("user_id", userId).is("deleted_at", null)).data ?? []) as AppRow[];
    let proposed = 0;
    let unfinished = fresh.length > batch.length;
    let capped: OverCapError | AiOffError | null = null;

    for (const id of batch) {
      const mail = await readMail(acct, id);
      // An email from before the scan started (Gmail's after: is by day) is left alone.
      if (mail.date < new Date(state.data.started_at)) {
        await admin.from("inbox_messages").insert({ message_id: id, received_at: mail.date.toISOString(), kind: "irrelevant" });
        continue;
      }
      let label: Awaited<ReturnType<typeof classify>>;
      try {
        label = await classify(admin, mail);
      } catch (e) {
        if (!isClaudeRefused(e)) throw e;
        capped = e;
        break;
      }
      if (!label) {
        unfinished = true; // the model was unreachable: try this one again next run
        continue;
      }
      const { error } = await admin.from("inbox_messages").insert({ message_id: id, received_at: mail.date.toISOString(), kind: label.kind });
      if (error) continue; // another run got to it first
      if (label.kind === "irrelevant" || !label.company) continue;

      const app = matchApplication(apps, label.company, label.role);
      const p = proposal(label.kind, app);
      if (!p) continue;
      await admin.from("pending_inbox_updates").insert({
        message_id: id, kind: label.kind, company: app?.company ?? label.company, role: label.role ?? app?.position ?? null,
        email_date: mail.date.toISOString().slice(0, 10), subject: mail.subject.slice(0, 300), sender: mail.from.slice(0, 200),
        application_id: p.applicationId, proposed_status: p.status,
      });
      proposed++;
    }

    // Over the spending cap: this run stops here and the window stays put, so the rest is
    // read once the cap resets. Not an error: the cron goes on to the other users.
    // AI switched off for them: the same, until the owner turns it back on.
    if (capped) {
      if (capped instanceof AiOffError) console.log(`[inbox] ${userId}: AI is off, scan skipped`);
      else console.log(`[inbox] ${userId}: over the Claude ${capped.period === "day" ? "daily" : "monthly"} cap, scan skipped until ${capped.resetsAt}`);
      return cron
        ? { status: 200, body: { scanned: batch.length, proposed, why: capped instanceof AiOffError ? "ai_off" : "over_cap" } }
        : { status: capped.status, body: { error: capped.message, proposed } };
    }

    // Move the window forward only when everything in it was handled.
    await admin.from("inbox_scan").update({ ...(unfinished ? {} : { last_scanned_at: started.toISOString() }), last_error: null }).eq("user_id", userId);
    return { status: 200, body: { found: ids.length, new: fresh.length, scanned: batch.length, proposed, more: unfinished } };
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), cron ? 500 : 502);
  }
}
