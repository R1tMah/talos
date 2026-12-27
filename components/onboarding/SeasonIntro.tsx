"use client";

import { useContext, useState } from "react";
import { IconBriefcase, IconCap, IconHeart } from "@/components/Icons";
import { RecoveryKeyBox } from "@/components/RecoveryKeyBox";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { FakePrivateJournalsActive } from "@/lib/privateJournals/FakePrivateJournalsActive";
import { PRIVATE_JOURNALS_COPY } from "@/lib/privateJournals/PRIVATE_JOURNALS_COPY";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";
import { seasonIntroSwitch } from "@/lib/privateJournals/seasonIntroSwitch";
import { seasonIntroTap } from "@/lib/privateJournals/seasonIntroTap";

/**
 * "Let's make a season.", before the form. The three rows show the idea; they aren't templates or
 * names to pick, so they don't respond to a tap.
 *
 * Above the button, the switch to keep Seasons and journals private, on by default. Nothing
 * happens on load: browsers only open the passkey prompt from a tap, so "Create my season" turns
 * it on, then shows the recovery key and becomes Continue.
 */
export function SeasonIntro({ onDone }: { onDone: () => void }) {
  const { preview } = useOnboardingActions();
  const walkPreview = useContext(FakePrivateJournalsActive);
  const privateJournals = useContext(PrivateJournalsContext);
  const shown = seasonIntroSwitch(privateJournals.status);
  const [on, setOn] = useState(true);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const tap = async () => {
    const action = seasonIntroTap({ status: privateJournals.status, preview: preview && !walkPreview, on, shownKey: recoveryKey !== null });
    if (action === "continue") return onDone();
    setBusy(true);
    setFailed(false);
    try {
      const result = await privateJournals.turnOn();
      if ("recoveryKey" in result) {
        setRecoveryKey(result.recoveryKey);
      } else {
        setOn(false);
        setCancelled(true);
      }
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <section className="ob-season">
      <h1 className="ob-season-title">
        Let&rsquo;s make a <em>season.</em>
      </h1>
      <p className="ob-season-lede">A season is a chapter of your life that you approach with intention.</p>
      <ul className="ob-season-examples">
        <li>
          <IconCap size={18} /> A semester at college
        </li>
        <li>
          <IconBriefcase size={18} /> A new chapter in your career
        </li>
        <li>
          <IconHeart size={18} /> A period of personal growth
        </li>
      </ul>
      <p className="ob-season-quote">Have a conversation with the version of yourself at the end of this season.</p>
      <p className="ob-season-lede">Write down your intentions today, and come back to reflect when the season ends.</p>
      {recoveryKey !== null ? (
        <RecoveryKeyBox recoveryKey={recoveryKey} />
      ) : shown !== "hidden" && (
        <div className="card pad private-switch">
          <div>
            <p><strong>{PRIVATE_JOURNALS_COPY.headline}</strong></p>
            <p className="muted">{PRIVATE_JOURNALS_COPY.line}</p>
          </div>
          <button
            type="button" role="switch" className="switch" aria-label={PRIVATE_JOURNALS_COPY.headline}
            aria-checked={shown === "already_on" || on} disabled={shown === "already_on" || busy}
            onClick={() => {
              setOn((v) => !v);
              setCancelled(false);
              setFailed(false);
            }}
          />
        </div>
      )}
      {cancelled && <p className="muted" role="status">{PRIVATE_JOURNALS_COPY.later}</p>}
      {failed && <p role="alert">Couldn&rsquo;t turn it on. Try again, or switch it off for now.</p>}
      <div className="ob-season-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={tap} disabled={busy}>
          {recoveryKey !== null ? "Continue" : "Create my season"}
        </button>
      </div>
    </section>
  );
}
