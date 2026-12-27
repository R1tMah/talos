"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ChangeList } from "@/components/ChangeList";
import { DataTable, type DividerRow } from "@/components/DataTable";
import { ExportButton } from "@/components/ExportButton";
import { LoadFailed } from "@/components/LoadFailed";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { FormSheet, Sheet, type Field } from "@/components/FormSheet";
import { PhasesSheet } from "@/components/PhasesSheet";
import { PageSkeleton } from "@/components/Skeleton";
import { SummaryStrip } from "@/components/StatCard";
import { Fab, ScreenHeader, SectionTitle, Segmented, Tag } from "@/components/ui";
import { IconChevron } from "@/components/Icons";
import { useWeekReveal } from "@/components/useWeekReveal";
import { validateWeightNote } from "@/lib/validateWeightNote";
import { WeightAddMenu } from "@/components/WeightAddMenu";
import { WeightChart } from "@/components/WeightChart";
import { WeightJumpDate } from "@/components/WeightJumpDate";
import { WeightJumpNote } from "@/components/WeightJumpNote";
import { WeightLatestButton } from "@/components/WeightLatestButton";
import { WeightLog } from "@/components/WeightLog";
import { WeightNotesImport } from "@/components/WeightNotesImport";
import { WeightPhaseBreakHelp } from "@/components/WeightPhaseBreakHelp";
import { fmtRange, overlaps } from "@/lib/breaks";
import { addDays, fmtDay, fmtDow, logicalToday, weekStart } from "@/lib/date";
import { firstEntryOfWeek } from "@/lib/firstEntryOfWeek";
import { nearestWeek } from "@/lib/nearestWeek";
import { orderWeightLog } from "@/lib/orderWeightLog";
import type { Break, WeightEntry } from "@/lib/types";
import { notesApi } from "@/lib/notesData";
import { weekAnchor } from "@/lib/weekAnchor";
import { weekJumpNote } from "@/lib/weekJumpNote";
import { weekRange } from "@/lib/weekRange";
import { useWeightData, weightApi, weightLogOf, type WriteResult } from "@/lib/weightData";
import { weightDailyItems } from "@/lib/weightDailyItems";
import { weightJumpRange } from "@/lib/weightJumpRange";
import type { WeightNote } from "@/lib/weightLog";
import { weightNoteFields } from "@/lib/weightNoteFields";
import { weightOpenWeeks } from "@/lib/weightOpenWeeks";
import { weightSummary, type WeekSummary } from "@/lib/weightSummary";
import { weightTimeline } from "@/lib/weightTimeline";
import { WEIGHT_VIEWS, type WeightOrder, type WeightView } from "@/lib/weightViews";

const FIELDS: Field[] = [
  { name: "lb", label: "Weight (lb)", type: "number", full: true },
  { name: "date", label: "Date", type: "date" },
  { name: "note", label: "Note", placeholder: "Optional", trim: false },
];

const BREAK_FIELDS: Field[] = [
  { name: "start", label: "Start", type: "date" },
  { name: "end", label: "End (optional)", type: "date" },
  { name: "label", label: "Label", full: true, trim: false, placeholder: "Trip, week at home" },
];

function validateBreak(v: Record<string, unknown>) {
  if (!v.start) return "Start date is required.";
  if (!String(v.label ?? "").trim()) return "Label is required.";
  if (v.end && String(v.end) < String(v.start)) return "End date is before start date.";
  return null;
}

/** Break tag for a week row: the label exactly as typed, truncated only visually. */
function BreakTag({ b }: { b: Break }) {
  return (
    <span className="tag tag-break" title={`${b.label} · ${fmtRange(b)}`}>
      {b.label}
    </span>
  );
}

/** An average with the dates and the real number of days behind it. */
function weekItem(label: string, w: WeekSummary) {
  return {
    label,
    value: w.avg?.toFixed(1) ?? "–",
    unit: w.avg != null ? "lb" : undefined,
    sub: (
      <>
        {w.days} of 7 days
        <br />
        {weekRange(w.start, w.end)}
      </>
    ),
  };
}

/** A save that hit an existing weight on the same day. */
interface Conflict {
  existing: WeightEntry;
  lb: number;
  note?: string;
}

export function WeightScreen() {
  const { data, failed, reload } = useWeightData();
  const [sheet, setSheet] = useState<WeightEntry | "new" | null>(null);
  const [view, setView] = useState<WeightView>("timeline");
  const [order, setOrder] = useState<WeightOrder>("newest");
  const [noteSheet, setNoteSheet] = useState<WeightNote | "new" | null>(null);
  const [breakSheet, setBreakSheet] = useState<Break | "new" | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Phases: the list (true), one phase opened straight from the chart or the log (its id), or
  // "new" for a new phase's form from Add (ids are uuids, so never "new").
  const [phasesOpen, setPhasesOpen] = useState<boolean | string>(false);

  const entries = useMemo(() => data?.entries ?? [], [data]);
  const weeks = useMemo(() => data?.weeks ?? [], [data]);
  const summary = weightSummary(entries, weeks);
  const latest = entries[0];

  // Breaks are display-only: none of the numbers above use them.
  const breaks = useMemo(() => data?.breaks ?? [], [data]);
  const breaksIn = (week: string) => breaks.filter((b) => overlaps(b, week, addDays(week, 6)));

  // Entries, with a divider where each break begins as you read down.
  const daily = useMemo(
    () =>
      weightDailyItems(entries, breaks, order).map((i): WeightEntry | DividerRow =>
        i.kind === "entry"
          ? i.entry
          : {
              id: `break-${i.brk.id}`,
              divider: true as const,
              label: `Break, ${fmtRange(i.brk)}, ${i.brk.label}`,
              onClick: () => setBreakSheet(i.brk),
              content: (
                <>
                  <span className="num">{fmtRange(i.brk)}</span> · {i.brk.label}
                </>
              ),
            },
      ),
    [entries, breaks, order],
  );

  const timeline = useMemo(() => weightTimeline(orderWeightLog(data ? weightLogOf(data) : [], order), order), [data, order]);
  const phaseNames = useMemo(() => new Map((data?.phaseRows ?? []).map((p) => [p.id, p.name])), [data]);
  const weeksInOrder = useMemo(() => (order === "newest" ? weeks : [...weeks].reverse()), [weeks, order]);
  const viewMeta = WEIGHT_VIEWS.find((v) => v.value === view)!;
  const entryAnchors = useMemo(() => firstEntryOfWeek(daily.filter((r): r is WeightEntry => !("divider" in r))), [daily]);
  const jumpRange = useMemo(() => weightJumpRange(entries), [entries]);
  // A dot for every day with words on it: a weigh-in's own note or a note on its own.
  const noteDays = useMemo(
    () => [...new Set([...entries.filter((e) => e.note?.trim()).map((e) => e.date), ...(data?.notes ?? []).map((n) => n.date)])],
    [entries, data],
  );

  const historyRef = useRef<HTMLElement>(null);
  const reveal = useWeekReveal();
  const [jumpNote, setJumpNote] = useState<{ text: string; n: number } | null>(null);
  const clearJumpNote = useCallback(() => setJumpNote(null), []);
  const weekKeys = useMemo(() => weeks.map((w) => w.week), [weeks]);
  // What the person opened or closed in Timeline; a week History lands on is set open.
  const [weekOpen, setWeekOpen] = useState<Record<string, boolean>>({});
  const openWeeks = useMemo(() => weightOpenWeeks(weekKeys, weekOpen), [weekKeys, weekOpen]);
  /**
   * Brings a week (its Monday) into view in the current History view and order, leaving the
   * view, the sort and the chart as they are. A week with no weigh-ins goes to the nearest one
   * that has some, and says so. The chart's Show in history calls this.
   */
  const showWeek = useCallback(
    (week: string) => {
      const shown = nearestWeek(week, weekKeys);
      if (!shown) return;
      const text = weekJumpNote(week, shown);
      setJumpNote((prev) => (text ? { text, n: (prev?.n ?? 0) + 1 } : null));
      setWeekOpen((o) => (o[shown] ? o : { ...o, [shown]: true }));
      reveal(shown);
    },
    [weekKeys, reveal],
  );

  /** Writes a weight note; any failure becomes the plain "Failed" message. */
  const runNote = async (write: Promise<{ status: string }>) => {
    setNotice(null);
    if ((await write).status !== "saved") setNotice("Failed");
    await reload();
  };

  /** Runs a write, reloads on success, and turns anything else into a plain message. */
  const run = async (write: Promise<WriteResult>, onConflict?: (existing: WeightEntry) => void) => {
    setNotice(null);
    const r = await write;
    if (r.status === "conflict" && onConflict) return onConflict(r.existing);
    if (r.status === "conflict") setNotice(`${fmtDay(r.existing.date)} already has a weight.`);
    else if (r.status !== "saved") setNotice("Failed");
    await reload();
  };

  if (!data) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Weight" back="/tabs" />
        <LoadFailed message="Couldn’t load Weight." onRetry={reload} />
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  return (
    <main className="screen weight-screen">
      <ScreenHeader
        title="Weight"
        back="/tabs"
        right={
          <>
            <button type="button" className="btn btn-sm" onClick={() => setImporting(true)}>
              Import
            </button>
            <ArchiveButton tab="weight" />
            <ExportButton tab="weight" />
          </>
        }
      />
      <ArchivedBar tab="weight" />
      {importing && <WeightNotesImport existing={entries} onClose={() => setImporting(false)} />}

      {!entries.length && (
        <div className="card pad">
          <p style={{ margin: 0 }}>No weigh-ins yet.</p>
          <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "6px 0 var(--s-3)" }}>
            Keep your weight in a notes app? Paste the whole note and every dated line comes in at once.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setImporting(true)}>
            Import from notes
          </button>
        </div>
      )}

      <SummaryStrip
        items={[
          {
            label: "Latest weigh-in",
            value: summary.latest ? summary.latest.lb.toFixed(1) : "–",
            unit: summary.latest ? "lb" : undefined,
            sub: summary.latest ? `${fmtDow(summary.latest.date)} ${fmtDay(summary.latest.date)}` : "None yet",
          },
          weekItem("This week avg", summary.thisWeek),
          weekItem("Last week avg", summary.lastWeek),
        ]}
      />

      {notice && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice}
        </p>
      )}

      <WeightChart
        weeks={weeks}
        phases={data.phases}
        phaseRows={data.phaseRows}
        breaks={breaks}
        noteDays={noteDays}
        onPhase={setPhasesOpen}
        onBreak={setBreakSheet}
        onShowWeek={showWeek}
      />

      <div className="break-bar">
        <span className="legend">
          <span className="phase-swatch" /> Phase
          <span className="break-swatch" style={{ marginLeft: 6 }} /> Break
        </span>
        <button type="button" className="btn btn-sm" onClick={() => setPhasesOpen(true)}>
          Edit phases
        </button>
      </div>
      <WeightPhaseBreakHelp phases={data.phaseRows.length} breaks={breaks.length} />
      {phasesOpen && (
        <PhasesSheet
          phases={data.phaseRows}
          adding={phasesOpen === "new"}
          editId={typeof phasesOpen === "string" && phasesOpen !== "new" ? phasesOpen : undefined}
          onClose={() => setPhasesOpen(false)}
          onChanged={reload}
        />
      )}

      <section className="weight-history" aria-label="History" ref={historyRef}>
        <SectionTitle
          right={
            <>
              <span className="weight-history-add">
                <WeightAddMenu
                  onPick={(kind) =>
                    kind === "weighin" ? setSheet("new") : kind === "note" ? setNoteSheet("new") : kind === "phase" ? setPhasesOpen("new") : setBreakSheet("new")
                  }
                />
              </span>
              <span className="weight-history-tools">
                {jumpRange && <WeightJumpDate min={jumpRange.min} max={jumpRange.max} onPick={(date) => showWeek(weekStart(date))} />}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setOrder(order === "newest" ? "oldest" : "newest");
                    setJumpNote(null);
                  }}
                  aria-label={`Sorted ${order} first. Show ${order === "newest" ? "oldest" : "newest"} first`}
                >
                  <span className="faint">Sort</span> {order === "newest" ? "Newest first" : "Oldest first"}
                </button>
              </span>
            </>
          }
        >
          History
        </SectionTitle>
        <Segmented
          options={WEIGHT_VIEWS}
          value={view}
          onChange={(v) => {
            setView(v);
            setJumpNote(null);
          }}
        />
        <div className="weight-history-about">
          <p>{viewMeta.about}</p>
        </div>

        {view === "timeline" ? (
          <WeightLog
            rows={timeline}
            open={openWeeks}
            onToggle={(week) => setWeekOpen((o) => ({ ...o, [week]: !openWeeks.has(week) }))}
            phaseName={(id) => phaseNames.get(id) ?? null}
            onDay={(e) => setSheet(e)} onBreak={(b) => setBreakSheet(b)} onNote={(n) => setNoteSheet(n)} onPhase={setPhasesOpen} />
        ) : view === "averages" ? (
          <DataTable
            rows={weeksInOrder}
            // The non-chart way to a week: its Timeline card, in the same order.
            onRowClick={(r) => {
              setView("timeline");
              showWeek(r.week);
            }}
            columns={[
              {
                key: "week", label: "Week", width: "88px",
                render: (r) => (
                  <span id={weekAnchor(r.week)} tabIndex={-1}>
                    {weekRange(r.week, addDays(r.week, 6))}
                  </span>
                ),
              },
              { key: "avg", label: "Avg", width: "52px", align: "right", render: (r) => r.avg.toFixed(1) },
              { key: "days", label: "Days", width: "32px", align: "right", render: (r) => `${r.days}/7` },
              {
                key: "tag", label: "", width: "minmax(0, 1fr)",
                render: (r) => (
                  <span className="week-tags">
                    {breaksIn(r.week).map((b) => (
                      <BreakTag key={b.id} b={b} />
                    ))}
                    {r.partial && <Tag tone="tag-outline">partial</Tag>}
                  </span>
                ),
              },
              {
                key: "go", label: "", width: "20px", align: "right",
                render: () => (
                  <span className="weight-history-go">
                    <IconChevron size={16} />
                    <span className="visually-hidden">Show in Timeline</span>
                  </span>
                ),
              },
            ]}
          />
        ) : (
          <>
            <DataTable
              rows={daily}
              onAdd={() => setSheet("new")}
              onRowClick={(r) => setSheet(r)}
              onDelete={(r) => run(weightApi.remove(r.id))}
              columns={[
                {
                  key: "date", label: "Date", width: "1fr",
                  render: (r) => (
                    <>
                      <div className="cell-main" id={entryAnchors.has(r.id) ? weekAnchor(entryAnchors.get(r.id)!) : undefined} tabIndex={entryAnchors.has(r.id) ? -1 : undefined}>
                        {fmtDow(r.date)} {fmtDay(r.date)}
                      </div>
                      {r.note && <div className="cell-sub">{r.note}</div>}
                    </>
                  ),
                },
                { key: "lb", label: "lb", width: "56px", align: "right", render: (r) => r.lb.toFixed(1) },
                {
                  key: "edit", label: "", width: "20px", align: "right",
                  render: () => (
                    <span className="weight-history-go">
                      <IconChevron size={16} />
                      <span className="visually-hidden">Edit or delete</span>
                    </span>
                  ),
                },
              ]}
            />
          </>
        )}
      </section>

      <Fab onClick={() => setSheet("new")} label="Add weight" />
      <WeightJumpNote note={jumpNote} onDone={clearJumpNote} />
      {weekKeys.length > 0 && <WeightLatestButton week={weekKeys[0]} history={historyRef} view={view} order={order} onShow={() => showWeek(weekKeys[0])} />}

      {sheet && (
        <FormSheet
          title={sheet === "new" ? "Add weight" : "Edit weight"}
          fields={FIELDS}
          confirm={sheet !== "new"}
          initial={sheet === "new" ? { lb: latest?.lb.toFixed(1) ?? "", date: logicalToday() } : sheet}
          onClose={() => setSheet(null)}
          onDelete={sheet !== "new" ? () => (run(weightApi.remove(sheet.id)), setSheet(null)) : undefined}
          onSubmit={(v) => {
            const lb = v.lb as number;
            const date = v.date as string;
            const note = (v.note as string) || undefined;
            if (sheet === "new") run(weightApi.save(date, lb, note), (existing) => setConflict({ existing, lb, note }));
            else run(weightApi.update(sheet.id, date, lb, note));
            setSheet(null);
          }}
        />
      )}

      {breakSheet && (
        <FormSheet
          title={breakSheet === "new" ? "Add break" : "Edit break"}
          fields={BREAK_FIELDS}
          confirm={breakSheet !== "new"}
          validate={validateBreak}
          initial={breakSheet === "new" ? { start: logicalToday(), end: "", label: "" } : breakSheet}
          onClose={() => setBreakSheet(null)}
          onDelete={breakSheet !== "new" ? () => (run(weightApi.removeBreak(breakSheet.id)), setBreakSheet(null)) : undefined}
          onSubmit={(v) => {
            const start = v.start as string;
            const end = (v.end as string) || null;
            const label = v.label as string;
            if (breakSheet === "new") run(weightApi.saveBreak(start, end, label));
            else run(weightApi.updateBreak(breakSheet.id, start, end, label));
            setBreakSheet(null);
          }}
        />
      )}

      {noteSheet && (
        <FormSheet
          title={noteSheet === "new" ? "Add note" : `Note, ${fmtDay(noteSheet.date)}`}
          fields={weightNoteFields(noteSheet === "new")}
          confirm={noteSheet !== "new"}
          validate={(v) => validateWeightNote(v, noteSheet === "new")}
          initial={noteSheet === "new" ? { date: logicalToday(), body: "" } : { body: noteSheet.body }}
          onClose={() => setNoteSheet(null)}
          onDelete={noteSheet !== "new" ? () => (runNote(notesApi.remove(noteSheet.id)), setNoteSheet(null)) : undefined}
          onSubmit={(v) => {
            // Saved exactly as typed.
            const body = v.body as string;
            if (noteSheet === "new") runNote(notesApi.add("weight", v.date as string, body));
            else runNote(notesApi.setBody(noteSheet.id, body));
            setNoteSheet(null);
          }}
        />
      )}

      {conflict && (
        <Sheet title={`Update ${fmtDay(conflict.existing.date)}?`} onClose={() => setConflict(null)}>
          <ChangeList
            changes={[
              { field: "Weight", from: conflict.existing.lb.toFixed(1), to: conflict.lb.toFixed(1) },
              ...(conflict.note !== undefined ? [{ field: "Note", from: conflict.existing.note ?? "", to: conflict.note }] : []),
            ]}
          />
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={() => setConflict(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const { existing, lb, note } = conflict;
                run(weightApi.update(existing.id, existing.date, lb, note ?? existing.note));
                setConflict(null);
              }}
            >
              Confirm
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
