import { useState } from "react";
import type { ChatCard } from "@/lib/agent/cards";
import { targetLabel } from "@/lib/eod";
import { CHAT_TABS, type ChatTab } from "@/lib/tabs";
import { fmtDay, fmtNum, logicalToday } from "@/lib/date";
import { ChangeList } from "./ChangeList";
import { IconAlert, IconQuestion, IconX } from "./Icons";
import { closedNote } from "@/lib/chat/closedNote";
import { receiptHref } from "@/lib/chat/receiptHref";
import { receiptOf } from "@/lib/chat/receiptOf";
import { JournalPickCard } from "./JournalPickCard";
import { OptionChip } from "./OptionChip";
import { ReceiptCard } from "./ReceiptCard";
import { SaveError } from "./SaveError";
import { StatusCard } from "./StatusCard";

export interface CardHandlers {
  undo: () => void;
  choose: (i: number) => void;
  save: () => void;
  edit: () => void;
  confirm: () => void;
  cancel: () => void;
  fill: () => void;
  /** Absent when there's no prompt to bring back. */
  retry?: () => void;
  /** "Where does this go?" answered with a tab: the message is sent again to it. */
  pickTab: (tab: ChatTab) => void;
  /** Tabs that can be picked (not archived). */
  tabs: { key: ChatTab; label: string }[];
  /** The open EOD question: skip it, or stop the interview. Absent on answered ones. */
  eodSkip?: () => void;
  eodStop?: () => void;
  /** Save EOD, with the ids of the reminders ticked on the card. */
  saveEod: (doneReminderIds: string[]) => void;
  dismiss: () => void;
  /** "Which journal?" answered: the message is sent again with that destination. Absent when it can't be. */
  pickJournal?: (key: string) => void;
  /** Quick log's redirect: the + sheet, opened on `tab`'s form when given. */
  openPlus?: (tab?: ChatTab) => void;
  /** Trackers this user can open, for a receipt's View entry (visibleChatTabs). */
  openable?: ReadonlySet<string>;
}

/** "1,450 cal left", "320 cal over": what's left of a target, never a negative number. */
export const leftText = (left: number, unit: string) => {
  const n = Math.round(Math.abs(left));
  return left >= 0 ? `${fmtNum(n)} ${unit} left` : `${fmtNum(n)} ${unit} over`;
};

const grams = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const Done = ({ children }: { children: string }) => (
  <span className="faint" style={{ fontSize: "var(--t-sm)" }}>
    {children}
  </span>
);

/**
 * Every response in chat is one of these, built by code. No model prose. Without `on`, it's
 * read-only (Chat history). `id`: the message's, on a receipt, so Chat can find and focus it.
 */
export function ResultCard({ card, on, id }: { card: ChatCard; on?: CardHandlers; id?: string }) {
  const view = receiptOf(card);
  // While an answer saves, the card waits: its buttons off, the one tapped saying so (11C).
  const saving = "saving" in card && !!card.saving;
  const error = "error" in card ? card.error : undefined;
  // An answered question collapses to its title. What it led to is the receipt (or failure)
  // under it, so it doesn't say "Saved" a second time; only a close that wrote nothing says so.
  if ((view.state === "needs_input" || view.state === "confirmation") && !view.open && card.kind !== "quick_log") {
    const note = closedNote(card);
    return (
      <div className="rc resolved rc-closed">
        <span className="rc-closed-title">{view.title}</span>
        {note && <Done>{note}</Done>}
      </div>
    );
  }
  switch (card.kind) {
    case "saved":
      return <ReceiptCard view={view} href={on?.openable ? receiptHref(view, on.openable) : null} onUndo={on?.undo} anchorId={id} />;

    case "unsure":
      return <UnsureCard card={card} on={on} saving={saving} error={error} />;

    case "journal_pick":
      return <JournalPickCard card={card} onSave={on?.pickJournal} onCancel={on?.cancel} saving={saving} error={error} />;

    // An EOD question, asked by the chat page one at a time.
    case "ask":
      return (
        <div className="rc">
          <span className="label">
            End of day · {card.step} of {card.of}
          </span>
          <span className="rc-text">{card.text}</span>
          {on?.eodSkip && (
            <div className="rc-actions">
              <button type="button" className="btn btn-sm" onClick={on.eodSkip}>
                Skip
              </button>
              <button type="button" className="btn btn-sm" onClick={on.eodStop}>
                Stop
              </button>
            </div>
          )}
        </div>
      );

    // Everything the EOD answers will save, nothing written until Save EOD.
    case "eod":
      return <EodCard card={card} on={on} saving={saving} error={error} />;

    case "warning":
      return (
        <div className="rc" aria-busy={saving || undefined}>
          <div className="rc-line">
            {/* A confirmation (title given) asks; a warning flags something that looks off. */}
            <span className={`rc-icon${card.title ? "" : " warn"}`}>{card.title ? <IconQuestion /> : <IconAlert />}</span>
            <span className="rc-title">{card.title ?? <>That doesn&rsquo;t look right, are you sure?</>}</span>
          </div>
          <span className="rc-detail num">{card.detail}</span>
          <SaveError text={error} />
          {on && (
            <div className="rc-actions">
              <button type="button" className="btn btn-primary" disabled={saving} onClick={on.save}>
                {saving ? "Saving…" : (card.action ?? "Yes, save")}
              </button>
              <button type="button" className="btn" disabled={saving} onClick={on.edit}>
                Edit
              </button>
            </div>
          )}
        </div>
      );

    case "confirm":
      return (
        <div className="rc" aria-busy={saving || undefined}>
          <span className="label">{card.title}</span>
          <ChangeList changes={card.changes} />
          <SaveError text={error} />
          {on && (
            <div className="rc-actions">
              <button type="button" className="btn btn-primary" disabled={saving} onClick={on.confirm}>
                {saving ? "Saving…" : "Confirm"}
              </button>
              <button type="button" className="btn" disabled={saving} onClick={on.cancel}>
                Cancel
              </button>
            </div>
          )}
        </div>
      );

    case "estimate": {
      const midCal = Math.round((card.caloriesLow + card.caloriesHigh) / 2);
      const midProtein = Math.round(((card.proteinLow + card.proteinHigh) / 2) * 10) / 10;
      const past = card.date !== logicalToday();
      return (
        <div className="rc" aria-busy={saving || undefined}>
          <div className="rc-line">
            <span className="tag tag-outline">Estimate</span>
            <span className="rc-title">{card.name}</span>
          </div>
          <span className="rc-text num">
            {fmtNum(Math.round(card.caloriesLow))}–{fmtNum(Math.round(card.caloriesHigh))} cal · {grams(card.proteinLow)}–{grams(card.proteinHigh)} g protein
            {card.price != null && ` · $${card.price.toFixed(2)}`}
            {past && ` · ${fmtDay(card.date)}`}
          </span>
          <span className="rc-detail num">
            Confirming logs the midpoint ({fmtNum(midCal)} cal, {grams(midProtein)} g protein).
          </span>
          <SaveError text={error} />
          {on && (
            <div className="rc-actions">
              <button type="button" className="btn btn-primary" disabled={saving} onClick={on.confirm}>
                {saving ? "Saving…" : "Confirm"}
              </button>
              <button type="button" className="btn" disabled={saving} onClick={on.fill}>
                Edit
              </button>
              <button type="button" className="btn" disabled={saving} onClick={on.cancel}>
                Cancel
              </button>
            </div>
          )}
        </div>
      );
    }

    case "missing":
      return (
        <div className="rc" aria-busy={saving || undefined}>
          <div className="rc-line">
            <span className="rc-icon warn">
              <IconAlert />
            </span>
            <span className="rc-title">{card.title}</span>
          </div>
          <div className="missing-list">
            <span className="rc-detail">Missing</span>
            {card.missing.map((m) => (
              <span key={m.name} className="tag tag-outline">
                {m.label}
              </span>
            ))}
          </div>
          <SaveError text={error} />
          {on && (
            <div className="rc-actions">
              <button type="button" className="btn btn-primary" disabled={saving} onClick={on.fill}>
                {saving ? "Saving…" : "Fill in"}
              </button>
              <button type="button" className="btn" disabled={saving} onClick={on.cancel}>
                Cancel
              </button>
            </div>
          )}
        </div>
      );

    case "left": {
      // "Today" while it is; the date once it isn't (Chat history, or food logged to another day).
      const when = card.date === logicalToday() ? "Today" : fmtDay(card.date);
      return (
        <div className="rc rc-data">
          <div className="rc-line">
            <span className="rc-text num">
              {when}: {leftText(card.calTarget - card.cal, "cal")}, {leftText(card.proteinTarget - card.protein, "g protein")}
            </span>
          </div>
          <span className="faint num" style={{ fontSize: "var(--t-sm)" }}>
            {fmtNum(Math.round(card.cal))} / {fmtNum(card.calTarget)} cal · {Math.round(card.protein)} / {card.proteinTarget} g protein
          </span>
        </div>
      );
    }

    case "today_status":
    case "week_status":
      return <StatusCard card={card} />;

    case "quick_log":
      return (
        <div className="rc">
          <div className="rc-line">
            <span className="rc-text">
              {card.tab === "applications"
                ? "AI is off, so Chat can't read job details. Add the job with the form; the rest of Recruiting works without AI."
                : "Use the + button to log that."}
            </span>
            {on?.openPlus && (
              <button type="button" className="btn btn-sm" onClick={() => on.openPlus!(card.tab)}>
                {card.tab ? `Open ${CHAT_TABS.find((t) => t.key === card.tab)?.label ?? "+"}` : "Open +"}
              </button>
            )}
          </div>
        </div>
      );

    case "failed":
      return (
        <div className="rc">
          <div className="rc-line">
            <span className="rc-icon danger">
              <IconAlert />
            </span>
            <span className="rc-text" style={{ color: "var(--danger)" }}>
              {card.message ?? (card.detail ? `Failed: ${card.detail}` : "Failed")}
            </span>
            {on?.retry && (
              <button type="button" className="btn btn-sm" onClick={on.retry}>
                Retry
              </button>
            )}
            {on && (
                <button type="button" className="icon-btn" aria-label="Dismiss" onClick={on.dismiss}>
                  <IconX size={18} />
                </button>
            )}
          </div>
        </div>
      );
  }
}

const LAST_TIME = "Last time";

/**
 * "Where does this go?": the model's best readings, then any tab. When the owner filed a
 * message like this before, that tab comes first and says so.
 */
function UnsureCard({ card, on, saving, error }: { card: Extract<ChatCard, { kind: "unsure" }>; on?: CardHandlers; saving: boolean; error?: string }) {
  const [picking, setPicking] = useState(false);
  const suggested = card.suggested ? on?.tabs.find((t) => t.key === card.suggested) : undefined;
  const optionHit = suggested && card.options.findIndex((o) => o.tab === suggested.key);
  return (
    <div className="rc" aria-busy={saving || undefined}>
      <div className="rc-line">
        <span className="rc-icon warn">
          <IconQuestion />
        </span>
        <span className="rc-title">{card.title ?? "Where does this go?"}</span>
      </div>
      <SaveError text={error} />
      {saving && <span className="rc-detail">Saving…</span>}
      {on && (
        <>
          {suggested && <span className="rc-detail">You put something like this in {suggested.label} last time.</span>}
          <div className="rc-chips">
            {suggested && optionHit === -1 && (
              <button type="button" className="chip chip-suggested" disabled={saving} onClick={() => on.pickTab(suggested.key)}>
                <span className="chip-tool">
                  {suggested.label}
                  <span className="chip-note">{LAST_TIME}</span>
                </span>
              </button>
            )}
            {card.options.map((o, i) => (
              <OptionChip
                key={o.proposalId}
                tool={o.tool}
                fields={o.fields}
                note={suggested && i === optionHit ? LAST_TIME : undefined}
                disabled={saving}
                onClick={() => on.choose(i)}
              />
            ))}
          </div>
          {/* A narrower question (which saved meal?) is answered from its own options. */}
          {!card.title &&
            (picking ? (
              <div className="rc-tabs" role="group" aria-label="Put it in a tab">
                {on.tabs.map((t) => (
                  <button key={t.key} type="button" className="tab-chip" disabled={saving} onClick={() => on.pickTab(t.key)}>
                    {t.label}
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" className="btn btn-sm rc-more" disabled={saving} onClick={() => setPicking(true)}>
                Something else…
              </button>
            ))}
        </>
      )}
    </div>
  );
}

/** "Due today", "Due Nov 4" (overdue), or nothing for an undated reminder. */
const dueText = (due: string | null) => (!due ? "" : due === logicalToday() ? "Due today" : `Due ${fmtDay(due)}`);

/**
 * End of day: everything that will be saved, plus the open reminders due today or overdue
 * to tick off. Nothing is written until Save EOD, which saves the entries and marks the
 * ticked reminders done together.
 */
function EodCard({ card, on, saving, error }: { card: Extract<ChatCard, { kind: "eod" }>; on?: CardHandlers; saving: boolean; error?: string }) {
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const reminders = card.reminders ?? [];
  const toggle = (id: string) =>
    setDone((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const answers = card.answers ?? [];
  const entries = card.entries ?? [];
  const nothing = !card.notes.length && !card.spending.length && !answers.length && !entries.length && done.size === 0;
  return (
    <div className="rc" aria-busy={saving || undefined}>
      <span className="label">End of day · {fmtDay(card.date)}</span>
      {(card.notes.length > 0 || card.spending.length > 0 || answers.length > 0 || entries.length > 0) && (
        <div className="eod-lines">
          {card.notes.map((n, i) => (
            <div key={`n${i}`} className="eod-line">
              <span className="eod-key">{targetLabel(n.kind)}</span>
              <span className="eod-val">{n.body}</span>
            </div>
          ))}
          {answers.map((a, i) => (
            <div key={`a${i}`} className="eod-line">
              <span className="eod-key">{a.prompt}</span>
              <span className="eod-val">{a.body}</span>
            </div>
          ))}
          {card.spending.map((s, i) => (
            <div key={`s${i}`} className="eod-line">
              <span className="eod-key">Spending</span>
              <span className="eod-val num">
                ${s.amount.toFixed(2)} · {s.what} <span className="faint">({s.category})</span>
              </span>
            </div>
          ))}
          {/* Other tabs' entries, shown the way Chat shows them before saving. */}
          {entries.map((e, i) => (
            <div key={`e${i}`} className="eod-line">
              <span className="eod-key">{targetLabel(e.target)}</span>
              <span className="eod-val num">
                {e.fields.map(([k, v]) => `${k} ${v}`).join(" · ") || e.title}
              </span>
            </div>
          ))}
        </div>
      )}
      {reminders.length > 0 && (
        <div className="eod-lines">
          <span className="eod-key">Reminders: tick what got done</span>
          {reminders.map((r) => (
            <label key={r.id} className="eod-check">
              <input
                type="checkbox"
                checked={done.has(r.id)}
                disabled={!on || saving}
                onChange={() => toggle(r.id)}
              />
              <span className="eod-val">
                {r.body}
                {r.due && <span className="faint eod-due"> · {dueText(r.due)}</span>}
              </span>
            </label>
          ))}
        </div>
      )}
      {card.unclear?.map((u, i) => (
        <span key={`u${i}`} className="rc-detail">
          {u}
        </span>
      ))}
      <SaveError text={error} />
      {on && (
        <div className="rc-actions">
          <button type="button" className="btn btn-primary" disabled={nothing || saving} onClick={() => on.saveEod([...done])}>
            {saving ? "Saving…" : "Save EOD"}
          </button>
          <button type="button" className="btn" disabled={saving} onClick={on.cancel}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
