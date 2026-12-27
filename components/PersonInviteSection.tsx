"use client";

import { useState } from "react";
import styles from "@/components/BetaCandidates.module.css";
import { InviteShareButton } from "@/components/InviteShareButton";
import { SectionTitle } from "@/components/ui";
import { betaDayOf } from "@/lib/betaDayOf";
import { fmtDay } from "@/lib/date";
import type { Invite } from "@/lib/invites/addInvite";
import type { Notice } from "@/lib/people/Notice";
import { removeInvite } from "@/lib/people/removeInvite";

const day = (iso: string) => fmtDay(betaDayOf(iso));

/**
 * A person's invite: its email and code, whether it's been used, and Share link while it
 * hasn't. Its link carries the code, so they can sign up with any email. Signing up with an
 * email that has no invite is refused by the auth hook (public.before_user_created).
 */
export function PersonInviteSection({ invite, onChanged, onNotice }: { invite: Invite; onChanged: () => void; onNotice: (n: Notice | null) => void }) {
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    onNotice(null);
    setBusy(true);
    const n = await removeInvite(invite);
    setBusy(false);
    if (!n) return;
    onNotice(n);
    onChanged();
  };

  return (
    <>
      <SectionTitle>Invite</SectionTitle>
      <div className="card pad">
        <dl className={`num ${styles.dates}`} style={{ margin: 0 }}>
          <dt>Email</dt>
          <dd>{invite.email}</dd>
          <dt>Invited</dt>
          <dd>{day(invite.invited_at)}</dd>
          <dt>Code</dt>
          <dd>{invite.code}</dd>
          <dt>Used</dt>
          <dd>{invite.used_at ? `Signed up ${day(invite.used_at)}` : "Not yet"}</dd>
          <dt>AI at sign-up</dt>
          <dd>{invite.ai_enabled === false ? "Off" : "On"}</dd>
        </dl>
      </div>
      {!invite.used_at && <InviteShareButton code={invite.code} email={invite.email} primary block />}
      <button type="button" className="btn btn-block" disabled={busy} onClick={remove}>
        Remove invite
      </button>
    </>
  );
}
