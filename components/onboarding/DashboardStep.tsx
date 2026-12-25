"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { LoadFailed } from "@/components/LoadFailed";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { pickDraftTrackers } from "@/lib/pickDraftTrackers";
import { flipScrollTarget } from "@/lib/onboarding/flipScrollTarget";
import { initialArrangement } from "@/lib/onboarding/initialArrangement";
import { pickAnnouncement } from "@/lib/onboarding/pickAnnouncement";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import { suggestedFor } from "@/lib/onboarding/suggestedFor";
import { tabsOn } from "@/lib/onboarding/tabsOn";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { tabLabel } from "@/lib/tabs";
import { trackerNeeds } from "@/lib/trackerNeeds";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useDashboardCards } from "@/lib/useDashboardCards";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { OnboardingSeason } from "./OnboardingSeason";
import { SideTabs } from "./SideTabs";
import { TrackerPicker } from "./TrackerPicker";

type Side = "ob-trackers" | "ob-dashboard";

/**
 * "Choose what to track" and "Your dashboard" on one screen: the tracker switches, and Home's own
 * editor (DashboardLayout, hosted), both on one draft. On a wide screen they sit side by side, so a
 * switch visibly changes the dashboard next to it. On a phone a tablist flips between them, each
 * side keeping its own scroll position, and the live region says what a switch did to the side out
 * of sight. The hidden side stays mounted, so flipping keeps open accordions and the editor's
 * state. A switch shows or hides its card (or its place in a group) at once, and nothing is saved until Continue, which is the editor's Done: picks,
 * order, groups and stat picks in one save. The draft opens on the picks for this user
 * (startingPicks: last visit's, else the intents'), and a first visit also on a layout arranged for
 * how many that is (initialArrangement), so Continue with nothing touched saves only those.
 * `saved` and `intents` come from the onboarding state; `kept` is the draft this step's last Continue
 * left (the flow holds it), which a return opens on as it was. `onDone` gets the picks and draft
 * Continue left; `onDirty` tells the flow whether Back would lose changes made here, and `onPicks`
 * which trackers the draft has on, so the step count follows the Nutrition switch (null once gone).
 */
export function DashboardStep({ saved, kept, intents, healthFocus, career = null, revisedPicks, onDone, onDirty, onPicks }: {
  saved: string[];
  kept: DashboardDraft | null;
  intents: string[];
  healthFocus?: readonly HealthFocus[];
  /** The Career setup's answers when Career was picked: Career's trackers, and how Recruiting is laid out. */
  career?: CareerSetup | null;
  revisedPicks?: readonly string[] | null;
  onDone: (picks: string[], draft: DashboardDraft) => unknown;
  onDirty: (dirty: boolean) => void;
  onPicks: (picks: string[] | null) => void;
}) {
  const { preview, store, saveDashboard } = useOnboardingActions();
  const { dash, layout, cards, owner, archivedFailed, reloadArchived, chessKey } = useDashboardCards();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [side, setSide] = useState<Side>("ob-trackers");
  // As on the lesson screen: at 960px each column gets about 450px, wider than a phone, so the
  // editor's cards, ⠿ handles and ⋯ menus have the room they have on Home. Narrower, a column would
  // be narrower than a phone, and a portrait tablet reads better one side at a time. The
  // `.ob-dash[data-wide]` rules in onboarding.css follow this, not a media query of their own.
  const wide = useMediaQuery("(min-width: 960px)");
  const top = useRef<HTMLDivElement>(null);
  const scrolls = useRef<Partial<Record<Side, number>>>({});
  const scrollTo = useRef<number | null>(null);
  const draft = dash.draft;

  const among = useMemo(() => visibleTabSections(owner).flatMap((s) => s.keys as string[]), [owner]);
  const { canHave } = layout.seed;
  const { customJournalIds } = layout;
  // A return keeps the layout it saved; only a first visit is arranged for how many trackers it opens with.
  const start = useCallback((s: DashboardDraft) => {
    if (revisedPicks) return pickDraftTrackers(kept ?? s, revisedPicks, among);
    if (kept) return kept;
    const picked = pickDraftTrackers(s, startingPicks(saved, intents, healthFocus, career), among);
    return saved.length ? picked : initialArrangement(picked, among, canHave, customJournalIds, career);
  }, [kept, saved, intents, healthFocus, career, revisedPicks, among, canHave, customJournalIds]);
  const hosted = useMemo(() => ({ start }), [start]);

  useEffect(() => {
    onDirty(dash.dirty);
  }, [dash.dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  const archived = draft?.archived;
  useEffect(() => {
    if (archived) onPicks(tabsOn(archived));
  }, [archived, onPicks]);
  useEffect(() => () => onPicks(null), [onPicks]);

  const next = async () => {
    if (!draft) return;
    setBusy(true);
    if (!(await saveDashboard(dash))) return setBusy(false);
    // Remembered for the first-log examples and a return here; not worth stopping for.
    const tabs = tabsOn(draft.archived);
    await store.setTabs(tabs).catch(() => {});
    await store.logEvent("tabs_set", { tabs }).catch(() => {});
    onDone(tabs, draft);
  };

  const flip = (to: Side) => {
    if (to === side) return;
    scrolls.current[side] = window.scrollY;
    const el = top.current;
    const sideTop = el ? el.getBoundingClientRect().top + window.scrollY - 8 : 0;
    scrollTo.current = flipScrollTarget(scrolls.current[to], window.scrollY, sideTop);
    setSide(to);
  };
  useLayoutEffect(() => {
    if (scrollTo.current === null) return;
    window.scrollTo({ top: scrollTo.current, behavior: "instant" });
    scrollTo.current = null;
  }, [side]);

  const panel = (id: Side) => (wide ? {} : { id: `${id}-panel`, role: "tabpanel", "aria-labelledby": `${id}-tab`, hidden: side !== id });

  const proceed = (
    <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={!draft || busy || dash.saving}>
      {busy || dash.saving ? "Saving…" : "Continue"}
    </button>
  );

  return (
    <>
      <p className="ob-note ob-later">You can change all of this later, with Edit dashboard on Home and in Settings &gt; Trackers.</p>
      <div ref={top} className="ob-dash" data-wide={wide ? "" : undefined}>
        {!wide && (
          <div className="ob-flip-switch">
            <SideTabs
              label="Trackers or dashboard"
              tabs={[
                { id: "ob-trackers", label: "Trackers" },
                { id: "ob-dashboard", label: "Dashboard" },
              ]}
              value={side}
              onChange={flip}
            />
          </div>
        )}
        <div className="ob-flip-side ob-dash-pick" {...panel("ob-trackers")}>
          <div className="ob-dash-list">
            <section className="card ob-card">
              <h2>Choose what to track</h2>
              <p className="ob-note">
                Each one you turn on adds its card to your dashboard{wide ? ", next to this list." : ". Tap Dashboard above to see it."}
              </p>
              {draft ? (
                <TrackerPicker
                  isOn={(key) => !draft.archived.includes(key)}
                  onToggle={(key, on) => {
                    dash.pickTrackers(on ? [] : [key], [key]);
                    setSaid(pickAnnouncement(tabLabel(key), !on));
                  }}
                  disabled={busy || dash.saving}
                  needs={(key) => trackerNeeds(key, chessKey)}
                  suggestedFor={(key) => suggestedFor(key, intents, healthFocus, career)}
                />
              ) : archivedFailed ? (
                <LoadFailed onRetry={reloadArchived} />
              ) : (
                <div role="status">Loading trackers…</div>
              )}
            </section>
            {!wide && <button type="button" className="btn btn-block" onClick={() => flip("ob-dashboard")}>See your dashboard</button>}
          </div>
          {wide && proceed}
        </div>
        <div className="ob-flip-side ob-dash-preview" {...panel("ob-dashboard")}>
          <section className="card ob-card">
            <h2>Your dashboard</h2>
            <p className="ob-note">
              This is your Home, ready as it is. Drag a card by ⠿ to move it, or open its ⋯ menu to hide it or put it in a group. Naming groups and choosing a card&rsquo;s stats are under More options.
            </p>
            <p className="ob-note">Cards with nothing logged yet show made-up numbers tagged Example, so you can see what they&rsquo;ll look like. Examples are never saved.</p>
          </section>
          <OnboardingSeason cards={cards} />
          <DashboardLayout {...layout} seed={{ ...layout.seed, off: preview }} renderHidden={() => null} hosted={hosted} />
        </div>
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">{said}</p>
      {!wide && <div className="ob-continue-bar">{proceed}</div>}
    </>
  );
}
