"use client";

// Future Letters: write to yourself, seal it, and read it when it unlocks. Sealed letters
// show only their dates (and how many pictures they hold); the database never sends their
// text or pictures here (lib/lettersData.ts). "Hide text" makes the writer show nothing
// but a character count, for pasting old letters in without reading them.

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader, Segmented } from "@/components/ui";
import { fmtNum, toISO, todayISO } from "@/lib/date";
import {
  insertPictureMarker, keepPictureMarkers, letterParts, MAX_PICTURE_BYTES, MAX_PICTURES, ownPicture, postponeProblem, removePictureMarker,
  sealProblem, stripFutureMeChrome, unlockAt, untilText, writtenAt,
} from "@/lib/letters";
import { downscalePicture, lettersApi, useLetters, type DraftPicture, type OpenedLetter, type SealedLetter } from "@/lib/lettersData";
import { showToast } from "@/lib/undo";

const fmtDate = (iso: string | Date) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
const fmtWhen = (iso: string | Date) =>
  `${fmtDate(iso)} at ${new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
const picturesText = (n: number) => `${n} picture${n === 1 ? "" : "s"}`;
/** The bucket's own limit (migration 20261127100000); a downscaled picture is far below it. */
const STORED_PICTURE_BYTES = 5 * 1024 * 1024;

type Tab = "sealed" | "opened";

function Letters() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get("tab") === "opened" ? "opened" : "sealed");
  const { sealed, opened, failed, reload } = useLetters();
  const [writing, setWriting] = useState(false);
  const [reading, setReading] = useState<OpenedLetter | null>(null);
  // After a delete the letter's row goes, so focus goes back to Write a letter instead.
  const writeButton = useRef<HTMLButtonElement>(null);
  const deleted = useRef(false);

  const pick = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", t === "opened" ? "/tabs/letters?tab=opened" : "/tabs/letters");
    window.scrollTo({ top: 0 });
  };

  return (
    <main className="screen">
      <ScreenHeader title="Future Letters" back="/tabs" />
      <button ref={writeButton} type="button" className="btn btn-primary letter-write" onClick={() => setWriting(true)}>
        Write a letter
      </button>
      {failed ? (
        <p role="alert" className="muted">Failed to load your letters.</p>
      ) : !sealed || !opened ? (
        <PageSkeleton />
      ) : (
        <>
          <Segmented
            options={[
              { value: "sealed", label: `Sealed (${sealed.length})` },
              { value: "opened", label: `Opened (${opened.length})` },
            ]}
            value={tab}
            onChange={pick}
          />
          {tab === "sealed" ? (
            sealed.length ? (
              <section className="card list letter-list">
                {sealed.map((l) => <SealedRow key={l.id} l={l} onChange={reload} />)}
              </section>
            ) : (
              <p className="muted letter-empty">No sealed letters.</p>
            )
          ) : opened.length ? (
            <section className="card list letter-list">
              {opened.map((l) => <OpenedRow key={l.id} l={l} onOpen={() => setReading(l)} />)}
            </section>
          ) : (
            <p className="muted letter-empty">Nothing has unlocked yet.</p>
          )}
        </>
      )}
      {writing && (
        <Modal>
          <LetterWriter onClose={() => setWriting(false)} onSealed={() => { setWriting(false); reload(); }} onChanged={reload} />
        </Modal>
      )}
      {reading && (
        <Modal backTo={() => (deleted.current ? ((deleted.current = false), writeButton.current) : null)}>
          <LetterReader l={reading} onClose={() => setReading(null)} onDeleted={() => { deleted.current = true; setReading(null); reload(); }} />
        </Modal>
      )}
    </main>
  );
}

export default function LettersPage() {
  return (
    <Suspense>
      <Letters />
    </Suspense>
  );
}

/**
 * A full-screen overlay (the writer, the reader) as a true modal: rendered on <body>, with
 * everything else there (the page, the tab bar) inert while it's open, and focus handed
 * back to whatever opened it on close (or to `backTo()`'s element when it names one).
 */
function Modal({ children, backTo }: { children: ReactNode; backTo?: () => HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  // Taken while rendering, before the overlay's own autofocus moves focus inside it.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The opener can be gone on close: then the Write button.
    const back = () => backTo?.() ?? (opener?.isConnected ? opener : document.querySelector<HTMLElement>(".letter-write"));
    const others = [...document.body.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== el);
    const was = others.map((c) => c.inert);
    others.forEach((c) => (c.inert = true));
    return () => {
      others.forEach((c, i) => (c.inert = was[i]));
      const to = back();
      requestAnimationFrame(() => to?.focus());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [opener]);
  return createPortal(<div ref={ref}>{children}</div>, document.body);
}

// ---- Writing ----------------------------------------------------------------------------

function LetterWriter({ onClose, onSealed, onChanged }: { onClose: () => void; onSealed: () => void; onChanged: () => void }) {
  const [body, setBodyState] = useState("");
  const [pictures, setPictures] = useState<DraftPicture[]>([]);
  const [deliverDate, setDeliverDate] = useState("");
  const [writtenDate, setWrittenDate] = useState("");
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState("");
  const text = useRef<HTMLTextAreaElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  // The latest body and cursor, for pictures that finish downscaling one after another.
  const bodyRef = useRef("");
  const cursor = useRef(-1);
  const nextN = useRef(1);
  // Chosen once per letter, so a retry after a lost reply can't seal it twice.
  const letterId = useRef("");
  if (!letterId.current) letterId.current = crypto.randomUUID();
  const picturesRef = useRef<DraftPicture[]>([]);
  picturesRef.current = pictures;

  const setBody = (b: string) => {
    bodyRef.current = b;
    setBodyState(b);
  };

  useEffect(() => {
    text.current?.focus();
    // Thumbnails are object URLs: let them go with the writer.
    return () => picturesRef.current.forEach((p) => URL.revokeObjectURL(p.url));
  }, []);

  const trackCursor = () => {
    if (text.current) cursor.current = text.current.selectionStart;
  };

  const addPictures = async (files: File[]) => {
    setProblem("");
    setAdding(true);
    const added: DraftPicture[] = [];
    let why = "";
    const room = MAX_PICTURES - picturesRef.current.length;
    if (files.length > room) why = `A letter holds up to ${MAX_PICTURES} pictures.`;
    for (const file of files.slice(0, Math.max(0, room))) {
      if (!file.type.startsWith("image/")) {
        why = "Only pictures can go in a letter.";
        continue;
      }
      if (file.size > MAX_PICTURE_BYTES) {
        why = `${file.name || "That picture"} is over 10 MB.`;
        continue;
      }
      let blob: Blob;
      try {
        blob = await downscalePicture(file);
      } catch {
        why = `Couldn't read ${file.name || "that picture"}.`;
        continue;
      }
      if (blob.size > STORED_PICTURE_BYTES) {
        why = `${file.name || "That picture"} is too large even when shrunk.`;
        continue;
      }
      const n = nextN.current++;
      const next = insertPictureMarker(bodyRef.current, cursor.current, n);
      setBody(next.body);
      cursor.current = next.cursor;
      added.push({ n, blob, url: URL.createObjectURL(blob) });
    }
    setPictures((ps) => [...ps, ...added]);
    setAdding(false);
    if (why) setProblem(why);
    // The caret goes after the last picture, without opening the keyboard.
    requestAnimationFrame(() => text.current?.setSelectionRange(cursor.current, cursor.current));
  };

  const removePicture = (n: number) => {
    setBody(removePictureMarker(bodyRef.current, n));
    setPictures((ps) => {
      ps.filter((p) => p.n === n).forEach((p) => URL.revokeObjectURL(p.url));
      return ps.filter((p) => p.n !== n);
    });
  };

  const cancel = () => {
    if ((body.trim() || pictures.length) && !window.confirm("Discard this letter?")) return;
    onClose();
  };

  const seal = async () => {
    const now = new Date();
    const input = { body, deliverDate, writtenDate: writtenDate || null };
    const why = sealProblem(input, now);
    if (why) return setProblem(why);
    // The text leaves the screen before anything else happens. A pasted FutureMe page
    // loses the page around the letter (share panel, footer) on the way.
    // Pictures added in the part that's cut stay in the letter.
    const letter = keepPictureMarkers(body, stripFutureMeChrome(body));
    setBody("");
    setProblem("");
    setBusy(true);
    const opens = unlockAt(deliverDate, now);
    const res = await lettersApi.seal(letterId.current, letter, opens, writtenAt(input.writtenDate, now), pictures);
    setBusy(false);
    if ("error" in res) {
      // Put it back so nothing is lost, still hidden if it was. The pictures never left.
      setBody(letter);
      return setProblem(res.error);
    }
    if (res.already) {
      // The last try did seal it (its reply was lost), as it was then. What's here now may
      // have changed since, so it stays: Seal again makes it a new letter, Cancel drops it.
      letterId.current = crypto.randomUUID();
      setBody(letter);
      setProblem("Your last try did seal this letter, as it was then. Seal again to also seal this version as a new letter, or Cancel.");
      onChanged();
      return;
    }
    showToast({ text: `Sealed. Unlocks ${fmtWhen(opens)}.`, tone: "ok" });
    onSealed();
  };

  const count = pictures.length;
  return (
    <div className="editor letter-writer" role="dialog" aria-modal aria-label="New letter">
      <div className="editor-bar">
        <div style={{ width: 88, display: "flex" }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={cancel} disabled={busy}>Cancel</button>
        </div>
        <span className="editor-title">New letter</span>
        <div style={{ width: 88, display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--accent)", fontWeight: 600 }} onClick={seal} disabled={busy || adding}>
            {busy ? "Sealing…" : "Seal"}
          </button>
        </div>
      </div>
      <div className="letter-strip">
        <div className="letter-strip-row">
          <label className="letter-strip-field">
            <span className="label">Unlocks on</span>
            <input className="input" type="date" min={todayISO()} value={deliverDate} onChange={(e) => setDeliverDate(e.target.value)} />
          </label>
          <label className="letter-strip-field">
            <span className="label">Written on (if older)</span>
            <input className="input" type="date" max={todayISO()} value={writtenDate} onChange={(e) => setWrittenDate(e.target.value)} />
          </label>
        </div>
        <div className="letter-strip-row">
          <label className="letter-hide">
            <span>Hide text</span>
            <button type="button" role="switch" className="switch" aria-checked={hidden} aria-label="Hide text" onClick={() => setHidden(!hidden)} />
          </label>
          <span className="faint num letter-count">{body ? `${fmtNum(body.length)} characters${hidden ? ", hidden" : ""}` : " "}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => filePicker.current?.click()}
            disabled={busy || adding || count >= MAX_PICTURES}
          >
            {adding ? "Adding…" : "Add picture"}
          </button>
          <input
            ref={filePicker}
            className="visually-hidden"
            type="file"
            accept="image/*"
            multiple
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) addPictures(files);
            }}
          />
        </div>
        {problem && <p role="alert" className="letter-problem">{problem}</p>}
      </div>
      <textarea
        ref={text}
        className={hidden ? "letter-hidden" : undefined}
        placeholder={hidden ? "Paste here. The text stays hidden." : "Dear future me…"}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          cursor.current = e.target.selectionStart;
        }}
        onSelect={trackCursor}
        onBlur={trackCursor}
        aria-label="Letter"
        spellCheck={!hidden}
        autoCapitalize="sentences"
        disabled={busy}
      />
      {count > 0 && !busy && (
        hidden ? (
          <p className="faint letter-pics-note">{picturesText(count)}</p>
        ) : (
          <div className="letter-pics" aria-label="Pictures">
            {pictures.map((p) => (
              <figure key={p.n} className="letter-thumb">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL */}
                <img src={p.url} alt={`Picture ${p.n}`} />
                <figcaption className="num">{p.n}</figcaption>
                <button type="button" className="letter-thumb-x" aria-label={`Remove picture ${p.n}`} onClick={() => removePicture(p.n)}>×</button>
              </figure>
            ))}
          </div>
        )
      )}
    </div>
  );
}

// ---- Sealed -----------------------------------------------------------------------------

function SealedRow({ l, onChange }: { l: SealedLetter; onChange: () => void }) {
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState("");
  const [problem, setProblem] = useState("");
  const current = new Date(l.deliverAt);

  const postpone = async () => {
    const why = postponeProblem(current, date);
    if (why) return setProblem(why);
    const err = await lettersApi.postpone(l.id, unlockAt(date, current));
    if (err) return setProblem(err);
    setMoving(false);
    onChange();
  };
  const remove = async () => {
    if (!window.confirm("Delete this sealed letter? It can't be recovered, and you won't see what it said.")) return;
    if (await lettersApi.remove(l.id)) onChange();
    else showToast({ text: "Couldn't delete it.", tone: "error" });
  };

  return (
    <div className="letter-row">
      <span className="letter-env" aria-hidden>✉</span>
      <div className="letter-row-main">
        <span className="num">Unlocks {fmtWhen(l.deliverAt)}</span>
        <span className="faint num letter-sub">
          {untilText(current)} · written {fmtDate(l.writtenAt)}{l.pictures > 0 && ` · ${picturesText(l.pictures)}`}
        </span>
        {moving && (
          <div className="letter-move">
            <input className="input" type="date" min={toISO(current)} value={date} onChange={(e) => setDate(e.target.value)} aria-label="New unlock date" />
            <button type="button" className="btn btn-sm btn-primary" onClick={postpone}>Save</button>
            <button type="button" className="btn btn-sm" onClick={() => { setMoving(false); setProblem(""); }}>Cancel</button>
            {problem && <span role="alert" className="letter-problem">{problem}</span>}
          </div>
        )}
      </div>
      {!moving && (
        <div className="letter-actions">
          <button type="button" className="btn btn-sm" onClick={() => { setDate(""); setMoving(true); }}>Postpone</button>
          <button type="button" className="btn btn-sm" onClick={remove} aria-label="Delete sealed letter">Delete</button>
        </div>
      )}
    </div>
  );
}

// ---- Opened -----------------------------------------------------------------------------

const emailStatus = (l: OpenedLetter) =>
  l.emailedAt ? "Emailed to you" : l.emailError ? `Email failed: ${l.emailError} Trying again every 15 minutes.` : "Emailing soon";

function OpenedRow({ l, onOpen }: { l: OpenedLetter; onOpen: () => void }) {
  const emailFailed = !!l.emailError && !l.emailedAt;
  return (
    <button type="button" className="letter-row letter-row-btn" onClick={onOpen}>
      <span className="letter-env open" aria-hidden>✉</span>
      <span className="letter-row-main">
        <span>Written {fmtDate(l.writtenAt)}</span>
        <span className="faint num letter-sub">
          Opened {fmtDate(l.openedAt)} · <span className={emailFailed ? "letter-problem" : undefined}>
            {l.emailedAt ? "emailed" : emailFailed ? "email failed" : "emailing soon"}
          </span>
        </span>
      </span>
      <span className="letter-chev faint" aria-hidden>›</span>
    </button>
  );
}

function LetterReader({ l, onClose, onDeleted }: { l: OpenedLetter; onClose: () => void; onDeleted: () => void }) {
  const parts = useMemo(() => letterParts(l.body), [l.body]);
  const [urls, setUrls] = useState<Map<string, string> | null>(null);

  useEffect(() => {
    let live = true;
    const paths = [...new Set(parts.flatMap((p) => (p.kind === "picture" && ownPicture(l.id, p.path) ? [p.path] : [])))];
    lettersApi.pictureUrls(paths).then((m) => live && setUrls(m)).catch(() => live && setUrls(new Map()));
    return () => {
      live = false;
    };
  }, [parts, l.id]);

  const remove = async () => {
    if (!window.confirm("Delete this letter for good?")) return;
    if (await lettersApi.remove(l.id)) onDeleted();
    else showToast({ text: "Couldn't delete it.", tone: "error" });
  };

  const emailFailed = !!l.emailError && !l.emailedAt;
  return (
    <div className="editor letter-reader" role="dialog" aria-modal aria-label={`Letter written ${fmtDate(l.writtenAt)}`}>
      <div className="editor-bar">
        <div style={{ width: 88, display: "flex" }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} autoFocus>Close</button>
        </div>
        <span className="editor-title">Written {fmtDate(l.writtenAt)}</span>
        <div style={{ width: 88, display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={remove}>Delete</button>
        </div>
      </div>
      <div className="letter-read">
        <p className="faint num letter-sub">Opened {fmtWhen(l.openedAt)}</p>
        <div className="letter-body">
          {parts.map((p, i) =>
            p.kind === "text" ? (
              <span key={i} className="letter-read-text">{p.text}</span>
            ) : (
              <LetterPicture key={i} url={ownPicture(l.id, p.path) ? urls?.get(p.path) : undefined} loading={urls === null && ownPicture(l.id, p.path)} />
            ),
          )}
        </div>
        <p className={emailFailed ? "letter-problem" : "faint letter-sub"}>{emailStatus(l)}</p>
      </div>
    </div>
  );
}

function LetterPicture({ url, loading }: { url: string | undefined; loading: boolean }) {
  const [broken, setBroken] = useState(false);
  if (loading) return <span className="letter-pic letter-pic-wait" aria-label="Loading picture" />;
  if (!url || broken) return <span className="letter-pic letter-pic-missing">Picture unavailable</span>;
  // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL
  return <img className="letter-pic" src={url} alt="Picture from the letter" onError={() => setBroken(true)} />;
}
