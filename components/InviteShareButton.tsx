"use client";

import { useState } from "react";
import { inviteLink } from "@/lib/invites/inviteLink";
import { inviteMessage } from "@/lib/invites/inviteMessage";
import { shareInvite, type ShareOutcome } from "@/lib/invites/shareInvite";

const LABEL: Partial<Record<ShareOutcome, string>> = { copied: "Copied", failed: "Couldn't copy", shared: "Shared" };

/**
 * Shares an invite's personal link with a short message: the phone's share sheet, or the
 * clipboard where there is none. The link carries the code, so the friend can sign up with any
 * email.
 */
export function InviteShareButton({ code, email, primary = false, block = false }: {
  code: string;
  email: string;
  primary?: boolean;
  block?: boolean;
}) {
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  const share = async () => {
    const out = await shareInvite(inviteMessage(inviteLink(location.origin, code)));
    setOutcome(out);
    setTimeout(() => setOutcome(null), 2500);
  };
  return (
    <button
      type="button"
      className={`btn${block ? " btn-block" : " btn-sm"}${primary ? " btn-primary" : ""}`}
      onClick={share}
      aria-label={outcome ? undefined : `Share the invite link for ${email}`}
    >
      {(outcome && LABEL[outcome]) ?? "Share link"}
    </button>
  );
}
