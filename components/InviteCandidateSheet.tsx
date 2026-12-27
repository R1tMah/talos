"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { InviteShareButton } from "@/components/InviteShareButton";
import type { BetaCandidate } from "@/lib/betaCandidatesData";
import { candidateInviteEmail } from "@/lib/invites/candidateInviteEmail";
import { inviteCandidate } from "@/lib/invites/inviteCandidate";
import type { Invite } from "@/lib/invites/addInvite";

/**
 * A beta candidate's Invite: confirm the email (and AI on or off, as Settings > Invites offers),
 * then one tap invites it, links it as their account and marks them Invited. The sheet then
 * offers their link to share. Sharing is a second tap because Safari opens the share sheet only
 * from a tap, not after the writes finish.
 */
export function InviteCandidateSheet({ candidate, onClose }: { candidate: BetaCandidate; onClose: () => void }) {
  const [email, setEmail] = useState(() => candidateInviteEmail(candidate));
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setError(null);
    const out = await inviteCandidate(candidate.id, email, ai);
    setBusy(false);
    if (out.ok) setInvite(out.invite);
    else setError(out.detail);
  };

  return (
    <Sheet title={`Invite ${candidate.name}`} onClose={onClose}>
      {invite ? (
        <div className="list" role="status">
          <p style={{ margin: 0 }}>
            {invite.used_at
              ? `${invite.email} has signed up already. ${candidate.name} is marked Invited.`
              : `${candidate.name} is invited as ${invite.email}${invite.ai_enabled === false ? ", AI off" : ""}. Send them their link: it works with any email they sign up with.`}
          </p>
          {!invite.used_at && <InviteShareButton code={invite.code} email={invite.email} primary block />}
          <button type="button" className="btn btn-block" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="list" onSubmit={submit}>
          <label className="field">
            <span className="label">Email</span>
            <input
              className="input" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" placeholder="friend@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!email}
            />
          </label>
          {/* Off: they start in no-AI mode (Settings > Users turns it back on). */}
          <label className="row" style={{ gap: "var(--s-2)" }}>
            <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} />
            <span className="row-label">AI on</span>
          </label>
          {error && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>{error}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || !email.trim()}>
            {busy ? "Inviting…" : "Invite"}
          </button>
        </form>
      )}
    </Sheet>
  );
}
