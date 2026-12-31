"use client";

import { useRouter } from "next/navigation";
import { useState, type ComponentProps, type ReactNode } from "react";
import { FullScreenEditor } from "./Editor";
import { FormSheet, Sheet } from "./FormSheet";
import { IconChevron, IconPlus } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { LoadFailed } from "@/components/LoadFailed";
import { ExportButton } from "./ExportButton";
import { LockedNotice } from "./LockedNotice";
import { SeasonJournalEntries } from "./SeasonJournalEntries";
import { useJournals } from "@/lib/journalsData";
import { useIsOwner } from "@/lib/useIsOwner";
import { useIsTextLocked } from "@/lib/privateJournals/useIsTextLocked";
import { useUnlockFirst } from "@/lib/privateJournals/useUnlockFirst";
import { useSeasonJournalPicks } from "@/lib/useSeasonJournalPicks";
import { logicalToday } from "@/lib/date";
import { dateOrNull, seasonProblem, seasonRange } from "@/lib/seasons";
import { dataChanged, showToast } from "@/lib/undo";
import { seasonsApi, useSeasons, type Season, type SeasonNote } from "@/lib/seasonsData";
import { fmtDate } from "@/lib/fmtDate";
import { REVIEW_LABEL } from "@/lib/seasonReviewLabel";
import { endedLabel } from "@/lib/seasonEnd/endedLabel";
import { seasonEnded } from "@/lib/seasonEnd/seasonEnded";
import Link from "next/link";


type Editing =
  | { kind: "plan"; season: Season; text: string }
  | { kind: "note"; season: Season; note: SeasonNote | null; text: string }
  // The closing review written before starting the next season; Done goes on to the season form.
  | { kind: "review"; season: Season; text: string };

type SheetState =
  | { kind: "wrapup"; season: Season } // offer a closing review of the current season
  | { kind: "edit"; season: Season }; // name and dates

/**
 * Long Term: every season the owner planned (a semester, a summer, a winter break),
 * with the plan written at the start and the dated updates and reviews written along
 * the way. All of it is the owner's own text, shown and saved exactly as written.
 *
 * The newest season is the current one. "Start a new season" first offers a closing
 * review of the current season, then opens onboarding's season form (name, dates and plan) on
 * its own page. Any season's name and dates can be changed, and any season can get updates.
 */
export function LongTermScreen({ title = "Seasons", switcher, back = "/tabs" }: { title?: string; switcher?: ReactNode; back?: string }) {
  const router = useRouter();
  const { rows, failed, reload } = useSeasons();
  const { picks, failed: picksFailed, reload: reloadPicks, savePick } = useSeasonJournalPicks();
  const { rows: journals } = useJournals();
  const owner = useIsOwner() === true;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [error, setError] = useState(false);
  const [sheetError, setSheetError] = useState(false);
  const unlockFirst = useUnlockFirst();

  if (!rows) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title={title} back={back} />
        {switcher}
        <LoadFailed message={`Couldn’t load ${title}.`} onRetry={reload} />
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const openSheet = (s: SheetState | null) => {
    setSheetError(false);
    setSheet(s);
  };

  const [current, ...past] = rows;

  const newSeason = () => router.push("/tabs/long-term/new?from=seasons");
  // The closing review and the new season are both Season text, so a locked device unlocks first.
  const startNewSeason = () => void unlockFirst(() => (current ? openSheet({ kind: "wrapup", season: current }) : newSeason()));

  const done = async () => {
    if (!editing) return;
    const e = editing;
    let res: { status: string } | null = null;
    if (e.kind === "plan") {
      if (e.text !== e.season.plan) res = await seasonsApi.update(e.season.id, e.season.name, e.text);
    } else if (e.kind === "review") {
      if (e.text.trim()) res = await seasonsApi.addNote(e.season.id, logicalToday(), e.text, REVIEW_LABEL);
    } else if (e.note) {
      // Clearing an update removes it, as in the notepads.
      if (!e.text.trim()) res = await seasonsApi.removeNote(e.note.id);
      else if (e.text !== e.note.body) res = await seasonsApi.updateNote(e.note, e.text);
    } else if (e.text.trim()) {
      res = await seasonsApi.addNote(e.season.id, logicalToday(), e.text);
    }
    if (res && res.status !== "saved") return setError(true); // stay in the editor so nothing typed is lost
    setError(false);
    setEditing(null);
    reload();
    // The review is the first step of starting a season: on to the form.
    if (e.kind === "review") newSeason();
  };

  // Only what changed is written: the name (with the plan as it is) and the dates are each one undoable action.
  const saveSeason = async (s: Season, v: Record<string, unknown>) => {
    const name = String(v.name);
    const startsOn = dateOrNull(v.starts), endsOn = dateOrNull(v.ends);
    if (name !== s.name) {
      const res = await seasonsApi.update(s.id, name, s.plan);
      if (res.status !== "saved") return setSheetError(true);
    }
    if (startsOn !== s.startsOn || endsOn !== s.endsOn) {
      const res = await seasonsApi.setDates(s.id, startsOn, endsOn);
      if (res.status !== "saved") {
        reload(); // the name may have saved
        return setSheetError(true);
      }
    }
    openSheet(null);
    reload();
  };

  const deleteSeason = async (s: Season) => {
    const res = await seasonsApi.remove(s.id);
    if (res.status === "not_found") {
      showToast({ text: "This season has already been removed." });
    } else if (res.status !== "saved") {
      return showToast({ text: "Couldn't delete the season. Try again.", tone: "error" });
    }
    setSheet((current) => current?.kind === "edit" && current.season.id === s.id ? null : current);
    dataChanged();
  };

  const editorTitle = (e: Editing) =>
    e.kind === "plan"
      ? `${e.season.name}: plan`
      : e.kind === "review"
        ? `${e.season.name}: review`
        : e.note?.date
          ? fmtDate(e.note.date)
          : e.season.id === current?.id
            ? "New update"
            : `${e.season.name}: new update`;

  return (
    <main className="screen">
      <ScreenHeader
        title={title}
        back={back}
        right={<ExportButton tab="longterm" />}
      />
      {switcher}
      {!current ? (
        <div className="card">
          <div className="empty">
            <span>No seasons yet.</span>
            <button type="button" className="btn btn-sm btn-primary" onClick={newSeason}>
              <IconPlus size={14} /> Start a season
            </button>
          </div>
        </div>
      ) : (
        <>
          <SeasonCard s={current} current journalProps={{ picks, picksFailed, reloadPicks, savePick, owner, journals }} onEdit={setEditing} onEditSeason={(s) => openSheet({ kind: "edit", season: s })} />
          {seasonEnded(current.endsOn, logicalToday()) && (
            <Link prefetch={false} className="season-lookback" href="/tabs/long-term/recap?from=seasons">Look back at {current.name}</Link>
          )}
          <button type="button" className="btn btn-block season-start" onClick={startNewSeason}>
            <IconPlus size={14} /> Start a new season
          </button>
          {past.length > 0 && <span className="label group-title">Past seasons</span>}
          {past.map((s) => {
            const range = seasonRange(s.startsOn, s.endsOn);
            const updates = s.notes.length ? `${s.notes.length} ${s.notes.length === 1 ? "update" : "updates"}` : "";
            return (
              <details key={s.id} className="card archived-acc season-past">
                <summary>
                  <span className="season-name">{s.name}</span>
                  <span className="faint season-meta">{[range, updates].filter(Boolean).join(" · ")}</span>
                  <IconChevron />
                </summary>
                <SeasonCard s={s} journalProps={{ picks, picksFailed, reloadPicks, savePick, owner, journals }} onEdit={setEditing} onEditSeason={(x) => openSheet({ kind: "edit", season: x })} />
                <Link prefetch={false} className="season-lookback season-lookback-past" href={`/tabs/long-term/recap?from=seasons&season=${s.id}`}>Look back at {s.name}</Link>
              </details>
            );
          })}
        </>
      )}

      {editing && (
        <FullScreenEditor
          title={editorTitle(editing)}
          value={editing.text}
          placeholder={
            editing.kind === "review"
              ? `How did ${editing.season.name} go? Leave it empty to skip.`
              : editing.kind === "plan" && !editing.season.plan
                ? "What's the plan for this season?"
                : undefined
          }
          onChange={(text) => setEditing({ ...editing, text })}
          onDone={done}
          left={
            editing.kind === "review" ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setError(false); setEditing(null); }}>
                Cancel
              </button>
            ) : undefined
          }
          note={error ? <span role="alert" style={{ color: "var(--danger)" }}>Couldn’t save. Check your connection and try again.</span> : undefined}
        />
      )}

      {sheet?.kind === "wrapup" && (
        <Sheet title={`Wrap up ${sheet.season.name}?`} onClose={() => openSheet(null)}>
          <p className="muted season-wrapup">
            Before starting the next season, write a closing review of {sheet.season.name}. It&apos;s saved as today&apos;s
            &ldquo;{REVIEW_LABEL}&rdquo; update, and {sheet.season.name} moves to Past seasons.
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={newSeason}>
              Skip
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const season = sheet.season;
                openSheet(null);
                setError(false);
                setEditing({ kind: "review", season, text: "" });
              }}
            >
              Write review
            </button>
          </div>
        </Sheet>
      )}

      {sheet?.kind === "edit" && (
        <FormSheet
          title={sheetError ? "Edit season: couldn't save, try again" : "Edit season"}
          fields={[
            { name: "name", label: "Name", type: "text" },
            { name: "starts", label: "Starts", type: "date" },
            { name: "ends", label: "Ends", type: "date" },
          ]}
          initial={{ name: sheet.season.name, starts: sheet.season.startsOn ?? "", ends: sheet.season.endsOn ?? "" }}
          validate={(v) => seasonProblem(v)}
          onSubmit={(v) => saveSeason(sheet.season, v)}
          onDelete={() => deleteSeason(sheet.season)}
          confirmDelete
          onClose={() => openSheet(null)}
        />
      )}
    </main>
  );
}

// The plan, the dated updates, the closing review and the journal entries are kept apart, each
// under its own heading: the first three are the season's own text, the last is read from journals.
function SeasonCard({ s, current, journalProps, onEdit, onEditSeason }: {
  s: Season;
  current?: boolean;
  journalProps: Pick<ComponentProps<typeof SeasonJournalEntries>, "picks" | "picksFailed" | "reloadPicks" | "savePick" | "owner" | "journals">;
  onEdit: (e: Editing) => void;
  onEditSeason: (s: Season) => void;
}) {
  const isLocked = useIsTextLocked();
  const unlockFirst = useUnlockFirst();
  // Renaming saves the plan with the name, so even the name and dates wait for an unlock. This `s`
  // is still the locked copy after unlocking (its plan is ""), so the editor only opens on the
  // next tap, once the reload has the real plan: opening it now would save over the plan.
  const editSeason = () => void unlockFirst(() => !s.planLocked && onEditSeason(s));
  const range = seasonRange(s.startsOn, s.endsOn);
  const updates = s.notes.filter((n) => n.label !== REVIEW_LABEL);
  const reviews = s.notes.filter((n) => n.label === REVIEW_LABEL);
  const note = (n: SeasonNote) => (
    <div key={n.id} className="season-note">
      <span className="label num">{[n.date && fmtDate(n.date), n.label !== REVIEW_LABEL && n.label].filter(Boolean).join(" · ")}</span>
      {isLocked(n) || isLocked(n.body) ? (
        <div className="season-text"><LockedNotice /></div>
      ) : (
        <button type="button" className="season-text" onClick={() => onEdit({ kind: "note", season: s, note: n, text: n.body })}>
          {n.body}
        </button>
      )}
    </div>
  );
  return (
    <section className={current ? "card season season-current" : "season"}>
      {current && (
        <div className="season-head">
          <span className="label">{s.endsOn && seasonEnded(s.endsOn, logicalToday()) ? `Now · ${endedLabel(s.endsOn, logicalToday())}` : "Now"}</span>
          <button type="button" className="season-name season-name-btn" onClick={editSeason} aria-label={`Edit ${s.name}: name and dates`}>
            {s.name}
          </button>
        </div>
      )}
      <button type="button" className={`season-dates${range ? "" : " faint"}`} onClick={editSeason}>
        {range ? `${range} · Edit` : "Add dates · Rename"}
      </button>
      <SeasonJournalEntries season={s} current={Boolean(current)} {...journalProps} onEditDates={editSeason} />
      <h3 className="label season-part">Plan</h3>
      {s.planLocked || isLocked(s) || isLocked(s.plan) ? (
        <div className="season-text"><LockedNotice /></div>
      ) : (
        <button type="button" className="season-text" onClick={() => onEdit({ kind: "plan", season: s, text: s.plan })}>
          {s.plan || <span className="faint">No plan written. Tap to add one.</span>}
        </button>
      )}
      {updates.length > 0 && <h3 className="label season-part">Updates</h3>}
      {updates.map(note)}
      <button type="button" className="btn btn-sm season-add" onClick={() => void unlockFirst(() => onEdit({ kind: "note", season: s, note: null, text: "" }))}>
        <IconPlus size={14} /> Add update
      </button>
      {reviews.length > 0 && <h3 className="label season-part">Closing review</h3>}
      {reviews.map(note)}
    </section>
  );
}
