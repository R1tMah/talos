import { NextResponse } from "next/server";
import type { ChatCard, ConfirmResponse } from "@/lib/agent/cards";
import { tabOf } from "@/lib/agent/archive";
import { commitCard } from "@/lib/agent/run";
import { userDb, proposer } from "@/lib/agent/server";
import { TOOLS } from "@/lib/agent/tools";
import type { Resolved } from "@/lib/agent/tools/Resolved";
import type { Json } from "@/lib/database.types";

const failed = (detail?: string, status = 200, extra: Partial<ConfirmResponse> = {}): NextResponse<ConfirmResponse> =>
  NextResponse.json({ cards: [{ kind: "failed", detail }], ...extra }, { status });

// Past this, a claimed proposal with no result stopped partway: it isn't still being committed.
const WORKING_MS = 2 * 60_000;

/**
 * Commits a stored proposal: "Yes, save", Confirm, a pick from "Where does this go?",
 * or a missing-fields card with its values. The client only sends the proposal id
 * (and values for the fields that were missing); what gets written comes from the server.
 *
 * The proposal id is the source of truth for a tap: sending it again (a response lost to the
 * network, a reload mid-save) gets the first result back (`replayed`), never a second write.
 */
export async function POST(req: Request): Promise<NextResponse<ConfirmResponse>> {
  const db = await userDb();
  if (!db) return failed(undefined, 401);

  let body: { proposalId?: unknown; values?: unknown };
  try {
    body = await req.json();
  } catch {
    return failed(undefined, 400);
  }
  if (typeof body.proposalId !== "string") return failed(undefined, 400);

  // Claim it in the same statement that checks it, so a double tap can't commit twice.
  const claimed = await db
    .from("pending_proposals")
    .update({ used_at: new Date().toISOString() })
    .eq("id", body.proposalId)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("tool, args, message_id")
    .maybeSingle();
  if (!claimed.data) {
    const prior = await db.from("pending_proposals").select("args, used_at").eq("id", body.proposalId).maybeSingle();
    const result = (prior.data?.args as { _result?: ChatCard[] } | null)?._result;
    if (Array.isArray(result)) return NextResponse.json({ cards: result, replayed: true });
    const usedAt = prior.data?.used_at;
    if (usedAt && Date.now() - new Date(usedAt).getTime() < WORKING_MS) return NextResponse.json({ cards: [], status: "working" });
    return failed("This was already handled or has expired.");
  }

  const { tool: name, message_id } = claimed.data;
  const { _option, _result, ...stored } = claimed.data.args as Resolved;
  const tool = TOOLS[name];
  if (!tool) return failed();

  let resolved: Resolved = stored;
  if (body.values && typeof body.values === "object") {
    if (!tool.fill) return failed(undefined, 400);
    const filled = tool.fill(stored, body.values as Record<string, unknown>);
    if (typeof filled === "string") {
      // Give the proposal back so the owner can fix the value and try again.
      await db.from("pending_proposals").update({ used_at: null }).eq("id", body.proposalId);
      if (message_id) await db.from("message_followups").insert({ message_id, cards: [{ kind: "failed", detail: filled }] });
      return failed(filled, 200, { retryable: true });
    }
    resolved = filled;
  }

  // Picking from "Where does this go?" means the model wasn't confident: log it for tuning.
  // The tab it went to is remembered, so a message like it suggests that tab first next time.
  if (_option && message_id) await db.from("message_log").update({ corrected: true, corrected_tab: tabOf(name, resolved) }).eq("id", message_id);

  const cards = await commitCard(name, resolved, { db }, proposer(db, message_id));
  // Kept on the proposal, so the same tap sent again gets this answer back.
  await db.from("pending_proposals").update({ args: { ...(claimed.data.args as Resolved), _result: cards } as unknown as Json }).eq("id", body.proposalId);
  // Kept with the message so Chat history shows what the tap led to.
  if (message_id) await db.from("message_followups").insert({ message_id, cards: cards as unknown as Json });
  return NextResponse.json({ cards });
}
