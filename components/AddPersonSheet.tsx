"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { InviteShareButton } from "@/components/InviteShareButton";
import { betaCandidatesApi } from "@/lib/betaCandidatesData";
import { addInvite, type Invite } from "@/lib/invites/addInvite";
import { inviteCandidate } from "@/lib/invites/inviteCandidate";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * People's +: a name, an email, or both. With an email it can invite at once (AI on or off),
 * then offers their link to share. A second tap, because Safari opens the share sheet only from
 * a tap. With a name it keeps them as a candidate too (linked by that email); with only a name it
 * just adds the candidate.
 */
export function AddPersonSheet({ onClose, onDone, onChanged }: {
  onClose: () => void;
  /** After an add that didn't invite: what to tell the owner. */
  onDone: (notice: { text: string; ok: boolean }) => void;
  /** Something was written that the candidate writes don't announce (an invite). */
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [invite, setInvite] = useState(true);
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [invited, setInvited] = useState<Invite | null>(null);

  const to = email.trim().toLowerCase();
  const who = name.trim();
  const inviting = !!to && (invite || !who);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!who && !to) return setError("Enter a name or an email.");
    if (who.length > 120) return setError("Keep the name to 120 characters.");
    if (to && !EMAIL.test(to)) return setError("That email doesn't look right.");
    if (notes.trim().length > 4000) return setError("Keep the notes to 4,000 characters.");
    setBusy(true);
    setError(null);
    try {
      if (!who) {
        const out = await addInvite(to, ai);
        if (out.status === "error") return setError(out.detail);
        onChanged();
        return setInvited(out.invite);
      }
      // A retry after a later step failed reuses the candidate it already added.
      let id = addedId;
      if (!id) {
        const res = await betaCandidatesApi.add({ name: who, contact: null, notes: notes.trim(), status: "candidate" });
        if (res.status !== "saved" || !res.id) return setError(res.status === "saved" || res.status === "failed" ? "Couldn't add them." : res.detail);
        id = res.id;
        setAddedId(id);
      }
      if (inviting) {
        const out = await inviteCandidate(id, to, ai);
        if (!out.ok) return setError(`${who} is added. ${out.detail}`);
        onChanged();
        return setInvited(out.invite);
      }
      if (to) {
        const linked = await betaCandidatesApi.setAccount(id, to);
        if (linked.status !== "saved") return setError(`${who} is added, but couldn't link ${to}.`);
      }
      onDone({ text: `Added ${who}.`, ok: true });
    } finally {
      setBusy(false);
    }
  };

  if (invited) {
    return (
      <Sheet title={`Invite ${who || invited.email}`} onClose={onClose}>
        <div className="list" role="status">
          <p style={{ margin: 0 }}>
            {invited.used_at
              ? `${invited.email} has signed up already.`
              : `${who || invited.email} is invited${who ? ` as ${invited.email}` : ""}${invited.ai_enabled === false ? ", AI off" : ""}. Send them their link: it works with any email they sign up with.`}
          </p>
          {!invited.used_at && <InviteShareButton code={invited.code} email={invited.email} primary block />}
          <button type="button" className="btn btn-block" onClick={onClose}>
            Done
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Add someone" onClose={onClose}>
      <form className="list" onSubmit={submit}>
        <label className="field">
          <span className="label">Name</span>
          <input className="input" placeholder="Alex Chen" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label className="field">
          <span className="label">Email</span>
          <input
            className="input" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" placeholder="friend@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {who && (
          <label className="field">
            <span className="label">Why they&rsquo;d be good for beta</span>
            <textarea className="input" rows={3} placeholder="What they track, why they'd stick with it, or what feedback they'd give" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        )}
        {to && who && (
          <label className="row" style={{ gap: "var(--s-2)" }}>
            <input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} />
            <span className="row-label">Invite now</span>
          </label>
        )}
        {inviting && (
          // Off: they start in no-AI mode (their page in People turns it back on).
          <label className="row" style={{ gap: "var(--s-2)" }}>
            <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} />
            <span className="row-label">AI on</span>
          </label>
        )}
        {error && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>{error}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || (!who && !to)}>
          {busy ? (inviting ? "Inviting…" : "Adding…") : inviting ? "Invite" : "Add"}
        </button>
      </form>
    </Sheet>
  );
}
