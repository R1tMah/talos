"use client";

import { useEffect, useState } from "react";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { useFeatures } from "@/lib/features/useFeatures";
import { checklistItems } from "@/lib/onboarding/checklistItems";
import { laptopLink } from "@/lib/onboarding/laptopLink";
import type { OnboardingState } from "@/lib/onboarding/types";
import { useChecklistFacts } from "@/lib/onboarding/useChecklistFacts";
import { ChecklistRows } from "./ChecklistRows";

/**
 * A phone's last screen: what's left needs a computer (the connector is added on the web, the
 * extension is Chrome's), so it lists that and gives the link to open there, by copy or, with
 * Google on and allowed to send, by email to themselves.
 */
export function FinishOnLaptopStep({ state, onDone }: { state: OnboardingState; onDone: () => void }) {
  const { archived } = useArchivedTabs();
  const aiOff = useAiOff() === true;
  const features = useFeatures();
  const facts = useChecklistFacts("computer", state.checklistDone);
  const [link, setLink] = useState("");
  const [canEmail, setCanEmail] = useState(false);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => setLink(laptopLink(location.origin)), []);
  const googleOn = !!features?.has("google");
  useEffect(() => {
    if (!googleOn) return;
    fetch("/api/onboarding/email-link")
      .then((r) => r.json())
      .then((out: { canSend?: boolean }) => setCanEmail(out.canSend === true), () => {});
  }, [googleOn]);

  // The extension saves to Applications: offered once Applications is known to be on.
  const items = checklistItems("computer", archived !== null && !archived.has("applications"), aiOff);

  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => setNote({ text: "Link copied. Open it on your laptop.", ok: true }),
      () => setNote({ text: `Couldn't copy. The link is ${link}`, ok: false }),
    );

  const email = async () => {
    setSending(true);
    setNote(null);
    const res = await fetch("/api/onboarding/email-link", { method: "POST" }).catch(() => null);
    const out = ((await res?.json().catch(() => null)) ?? {}) as { error?: string };
    setSending(false);
    setNote(res?.ok ? { text: "Sent. Open the email on your laptop.", ok: true } : { text: out.error ?? "Couldn't send. Copy the link instead.", ok: false });
  };

  return (
    <section className="card ob-card">
      <h2>Finish on your laptop</h2>
      <p className="ob-note">{items.length ? "You can log from here now. These last steps need a computer:" : "You can log from here now, and on a computer too."}</p>
      {items.length > 0 && <ChecklistRows items={items} facts={facts} links={false} />}
      <div className="ob-actions">
        <button type="button" className="btn btn-block" onClick={copy}>
          Copy link
        </button>
        {canEmail && (
          <button type="button" className="btn btn-block" onClick={email} disabled={sending}>
            {sending ? "Sending…" : "Email me the link"}
          </button>
        )}
      </div>
      {note && (
        <p className={note.ok ? "ob-note" : "ob-error"} role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      )}
      <p className="ob-note">They&rsquo;re also in Settings → Setup checklist.</p>
      <button type="button" className="btn btn-primary btn-block" onClick={onDone}>
        Done
      </button>
    </section>
  );
}
