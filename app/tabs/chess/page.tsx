"use client";

// Chess: a day's record, games and ratings for rapid, blitz and bullet, plus a summary of
// that day's week, read live from the owner's chess.com account (lib/chess.ts). The day
// bar picks the day (today by default). Games aren't stored; a note on a game is
// (public.chess_notes). A day is the app's 4 AM to 4 AM day on this device.
// ?game=<url>&end=<unix seconds> (a push notification's link) opens that game's day with
// its note sheet open.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { DayPicker } from "@/components/DayPicker";
import { ExportButton } from "@/components/ExportButton";
import { FormSheet } from "@/components/FormSheet";
import { IconPlus } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { SummaryStrip } from "@/components/StatCard";
import { ScreenHeader, SectionTitle } from "@/components/ui";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { chessProfile, CLASSES, dayBoundsOf, dayRecord, earliestDay, fmtChange, fmtRecord, monthsFor, rangeSummary, shownDay, type ChessGame } from "@/lib/chess";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { chessNotesApi, useChess, useChessNotes } from "@/lib/chessData";
import { addDays, fmtDay, fmtNum, logicalToday, weekStart } from "@/lib/date";
import { showToast } from "@/lib/undo";

const time = (sec: number) => new Date(sec * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const OUTCOME = { win: "W", loss: "L", draw: "D" } as const;

export default function ChessPage() {
  return (
    <Suspense>
      <Chess />
    </Suspense>
  );
}

function Chess() {
  const todayIso = logicalToday();
  const min = earliestDay();
  const params = useSearchParams();
  const linked = useRef({ url: params.get("game"), end: Number(params.get("end")) });
  const [picked, setPicked] = useState<string | null>(() =>
    linked.current.url && linked.current.end > 0 ? logicalToday(new Date(linked.current.end * 1000)) : null,
  );
  const date = shownDay(picked, todayIso, min);
  const isToday = date === todayIso;
  const on = isToday ? "today" : `on ${fmtDay(date)}`;
  const ws = weekStart(date);
  const { start, end } = dayBoundsOf(date);
  const weekFrom = dayBoundsOf(ws).start;
  const weekTo = Math.min(dayBoundsOf(addDays(ws, 7)).start, Math.floor(Date.now() / 1000));
  const months = monthsFor(weekFrom);

  const { chessKey, failed: settingsFailed, reload: retrySettings } = useArchivedTabs();
  const { data, failed, off, loading, reload } = useChess(chessKey, months, linked.current.url && linked.current.end > 0 ? "push" : "chess");
  const day = useMemo(() => (data ? rangeSummary(data.games, start, end) : null), [data, start, end]);
  const shown = useMemo(() => (data ? data.games.filter((g) => g.end >= start && g.end < end).reverse() : []), [data, start, end]);
  const played = useMemo(() => new Set(data?.games.map((g) => logicalToday(new Date(g.end * 1000)))), [data]);
  const { notes, loaded: notesLoaded, reload: reloadNotes } = useChessNotes(shown.map((g) => g.url));
  // A new object per opening, so a late save closes only the sheet it came from.
  const [sheet, setSheet] = useState<{ g: ChessGame } | null>(null);

  // The linked game's note opens once, after the notes load (so it never opens blank over a
  // saved note), and the link leaves the URL so a refresh doesn't open it again.
  useEffect(() => {
    const url = linked.current.url;
    if (!url || !data || !notesLoaded) return;
    const g = shown.find((x) => x.url === url);
    // Not on the day yet: wait while a longer range of months is still loading.
    if (!g && (loading || data.months < months)) return;
    linked.current.url = null;
    // Only the link's own parameters go; inside a group's page the URL stays that page's.
    const q = new URLSearchParams(window.location.search);
    q.delete("game");
    q.delete("end");
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
    if (g) setSheet({ g });
  }, [data, notesLoaded, shown, loading, months]);

  // The sheet stays open (with the draft) until the write succeeds.
  const saveNote = async (from: { g: ChessGame }, body: string) => {
    const r = await chessNotesApi.set(from.g.url, body);
    if (r.status !== "saved") return showToast({ text: "Couldn't save the note.", tone: "error" });
    setSheet((s) => (s === from ? null : s));
    await reloadNotes();
  };

  const header = (
    <ScreenHeader
      title="Chess"
      back="/tabs"
      right={
        <>
          <button type="button" className="btn btn-sm" disabled={loading} onClick={() => {
            if (!chessKey) return void retrySettings();
            void reload();
            void reloadNotes();
          }}>
            {loading ? "Loading…" : "Refresh"}
          </button>
          {/* Every game in every month, not just the weeks on screen. */}
          <ArchiveButton tab="chess" parentLoadsTabs />
          <ExportButton tab="chess" />
        </>
      }
    />
  );
  if (!data) {
    return (
      <main className="screen">
        {header}
        <ArchivedBar tab="chess" parentLoadsTabs />
        {off ? (
          <p className="muted">
            Add your chess.com username in <Link href="/settings/features">Settings</Link> to see your games here.
          </p>
        ) : failed || settingsFailed ? <p role="alert" className="muted">Couldn&rsquo;t reach chess.com. Try Refresh.</p> : <PageSkeleton />}
      </main>
    );
  }

  const record = dayRecord(data.games, start, end);
  const week = rangeSummary(data.games, weekFrom, weekTo);
  const weekRecord = dayRecord(data.games, weekFrom, weekTo);
  const weekGames = weekRecord.win + weekRecord.loss + weekRecord.draw;
  // The loaded games don't reach back to this week and loading them failed: say so rather
  // than show an empty day. (While they load, what's loaded stays shown.)
  const missing = data.months < months && failed && !loading;

  return (
    <main className="screen">
      {header}
      <ArchivedBar tab="chess" parentLoadsTabs />
      <a className="faint chess-user" href={chessProfile(data.username)} target="_blank" rel="noopener noreferrer">
        {data.username} on chess.com
      </a>

      <DayPicker date={date} today={todayIso} onChange={setPicked} has={played} min={min} />

      {missing ? (
        <p role="alert" className="muted">Couldn&rsquo;t load {fmtDay(date)}&rsquo;s games from chess.com. Try Refresh.</p>
      ) : (
        <>
          <SummaryStrip
            items={[{ label: isToday ? "Record today" : `Record, ${fmtDay(date)}`, value: fmtRecord(record, true), sub: "W-L-D" }]}
          />

          <SectionTitle>Ratings</SectionTitle>
          <div className="chess-classes">
            {CLASSES.map(({ key, label }) => {
              const s = data.stats[key];
              const d = day![key];
              // Today: the live rating. Another day: where that day's games left it.
              const rating = isToday ? s.rating : d.rating;
              return (
                <section key={key} className="card chess-class">
                  <span className="label">{label}</span>
                  <span className="stat-value num">{rating != null ? fmtNum(rating) : "–"}</span>
                  <span className={`num chess-change${d.change == null ? "" : d.change > 0 ? " up" : d.change < 0 ? " down" : ""}`}>
                    {d.change != null
                      ? `${fmtChange(d.change)} ${on}`
                      : d.rated
                        ? `Change unknown ${on}` // rated, but no earlier rating loaded to compare with
                        : d.played
                          ? `Unrated ${on}`
                          : `No games ${on}`}
                  </span>
                  <span className="faint num chess-sub">
                    {d.played ? `${d.played} ${on} · ${d.win}W ${d.loss}L ${d.draw}D` : " "}
                  </span>
                  {s.best != null && <span className="faint num chess-sub">Best {fmtNum(s.best)}</span>}
                </section>
              );
            })}
          </div>

          <SectionTitle>{ws === weekStart(todayIso) ? "This week" : `Week of ${fmtDay(ws)}`}</SectionTitle>
          <SummaryStrip
            items={[
              { label: "Record", value: fmtRecord(weekRecord, true), sub: "W-L-D" },
              { label: "Win %", value: weekGames ? `${Math.round((weekRecord.win / weekGames) * 100)}%` : "–", sub: weekGames === 1 ? "1 game" : `${weekGames} games` },
              ...CLASSES.map(({ key, label }) => {
                const c = week[key].change;
                return { label, value: c != null ? fmtChange(c) : "–", sub: "Rated" };
              }),
            ]}
          />

          <SectionTitle>{isToday ? <>Today&rsquo;s games</> : `Games on ${fmtDay(date)}`}</SectionTitle>
          {shown.length ? (
            <section className="card list">
              {shown.map((g) => (
                <GameRow key={g.url} g={g} note={notes[g.url]} canAdd={notesLoaded} onNote={() => setSheet({ g })} />
              ))}
            </section>
          ) : (
            <p className="muted">{isToday ? "No rapid, blitz or bullet games yet today." : `No rapid, blitz or bullet games on ${fmtDay(date)}.`}</p>
          )}
        </>
      )}

      {sheet && (
        <FormSheet
          title={`Note: vs ${sheet.g.opp}`}
          fields={[{ name: "body", label: "Note", type: "textarea", trim: false, placeholder: "What happened this game?" }]}
          initial={{ body: notes[sheet.g.url] ?? "" }}
          onClose={() => setSheet(null)}
          onDelete={notes[sheet.g.url] != null ? () => saveNote(sheet, "") : undefined}
          onSubmit={(v) => saveNote(sheet, String(v.body ?? ""))}
        />
      )}
    </main>
  );
}

/**
 * A game: the row links to it on chess.com; the note (or "+" to add one) opens the note
 * sheet. "+" waits for the notes to load, so it never opens a blank sheet over a saved note.
 */
function GameRow({ g, note, canAdd, onNote }: { g: ChessGame; note: string | undefined; canAdd: boolean; onNote: () => void }) {
  const label = CLASSES.find((c) => c.key === g.cls)!.label;
  return (
    <div className="chess-game">
      <div className="chess-game-head">
        <a className="row" href={g.url} target="_blank" rel="noopener noreferrer">
          <span className={`chess-outcome ${g.outcome}`} aria-label={g.outcome}>
            {OUTCOME[g.outcome]}
          </span>
          <span className="row-label">
            {g.opp} <span className="faint num">({g.oppRating})</span>
            <span className="faint chess-meta">
              {label} · {g.color === "white" ? "White" : "Black"}
              {g.rated ? "" : " · Unrated"}
            </span>
          </span>
          <span className="row-value num">
            {g.rating} · {time(g.end)}
          </span>
        </a>
        {note == null && canAdd && (
          <button type="button" className="icon-btn chess-note-add" onClick={onNote} aria-label={`Add a note on the game vs ${g.opp}`}>
            <IconPlus />
          </button>
        )}
      </div>
      {note != null && (
        <button type="button" className="chess-note" onClick={onNote}>
          {note}
        </button>
      )}
    </div>
  );
}
