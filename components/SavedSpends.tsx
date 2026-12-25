"use client";

// Saved spendings: purchases made often, saved once. Shown in Finances > Spending (the full
// list, with search and editing) and on Home (one-tap chips while the Spending chip is
// picked). One linked to a saved meal also logs that meal, with one Undo for both.

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Disclosure } from "@/components/Disclosure";
import { FormSheet, Sheet, type Field } from "@/components/FormSheet";
import { IconStar } from "@/components/Icons";
import { fmtMoney } from "@/lib/finances";
import { namesSummary } from "@/lib/folds/namesSummary";
import { logicalToday } from "@/lib/date";
import { linkToSend, priceToOffer, linkOptions, matchesSaved, NO_MEAL, pickByName } from "@/lib/savedSpendLinks";
import { showToast } from "@/lib/undo";
import { categoryFor, type SpendCategory, type SpendCategoryRow } from "@/lib/spending";
import { ownerListField } from "@/components/ownerListField";
import { useOwnerList } from "@/lib/useOwnerList";
import f from "./FoldRows.module.css";
import { savedSpendsApi, useSavedSpends, type MealChoice, type SavedSpend, type SavedSpendInput, type WriteResult } from "@/lib/spendingData";

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const savedFields = (meals: MealChoice[], categories: SpendCategoryRow[]): Field[] => [
  { name: "name", label: "Name", placeholder: "Iced latte, gym day pass, Uber home…", full: true },
  { name: "amount", label: "Amount ($)", type: "number", step: "0.01", optional: true, placeholder: "Blank if it varies" },
  ownerListField("spend", categories, { name: "category", label: "Category" }),
  { name: "aliases", label: "Other names (for chat)", placeholder: "latte, coffee", full: true, optional: true },
  // Only when there are saved meals to link to.
  ...(meals.length ? [{ name: "meal", label: "Also logs saved meal", type: "select", options: linkOptions(meals.map((m) => m.name)), full: true } as Field] : []),
];

/**
 * Form values to a write. `was` is the saved spending being edited: its link is sent only when
 * the picker changed, so an edit never clears a link to a meal that's deleted (and may come back).
 */
export function toSavedInput(v: Record<string, unknown>, meals: MealChoice[], was: SavedSpend | null = null): SavedSpendInput {
  const meal = pickByName(meals, v.meal);
  const mealId = meal?.id ?? null;
  // No picker shown (saved meals didn't load): not a link edit.
  const shown = typeof v.meal === "string";
  return {
    name: String(v.name).trim(),
    amount: finite(v.amount) ? Math.round(v.amount * 100) / 100 : null,
    category: String(v.category),
    aliases: [...new Set(String(v.aliases ?? "").split(",").map((a) => a.trim()).filter(Boolean))],
    mealId: !shown ? (was ? undefined : null) : linkToSend(mealId, was),
  };
}

const checkSaved = (v: Record<string, unknown>) =>
  !String(v.name ?? "").trim() ? "Give it a name." : finite(v.amount) && Math.round(v.amount * 100) <= 0 ? "Amount must be at least $0.01, or blank." : null;

/** Starting values for a new saved spending, or one prefilled from a logged entry. */
export type SavedDraft = { name: string; amount: number | ""; category: SpendCategory; aliases: string; meal: string };
const blank = (categories: SpendCategoryRow[]): SavedDraft => ({ name: "", amount: "", category: categoryFor(categories, "food"), aliases: "", meal: NO_MEAL });

/**
 * The add/edit sheet. `edit` is the saved spending, or a draft for a new one. Linking one with
 * no amount to a meal that has a price offers that price as its amount (the link replaces the
 * meal's price while it lasts); leaving it blank keeps "asked each time".
 */
export function SavedSpendSheet({
  edit, meals, onClose, write,
}: {
  edit: SavedSpend | SavedDraft;
  meals: MealChoice[];
  onClose: () => void;
  write: (w: Promise<WriteResult>, conflict: string) => void;
}) {
  const existing = "id" in edit ? edit : null;
  const { list: categories } = useOwnerList("spend");
  const [offer, setOffer] = useState<{ input: SavedSpendInput; price: number; meal: string } | null>(null);
  const send = (input: SavedSpendInput) => {
    write(existing ? savedSpendsApi.update(existing.id, input) : savedSpendsApi.save(input), `There's already a saved spending named ${input.name}.`);
    onClose();
  };

  if (offer) {
    return (
      <Sheet title="Use the meal's price?" onClose={onClose}>
        <p className="muted" style={{ margin: 0 }}>
          {offer.meal} costs {fmtMoney(offer.price)}. Linked, {offer.input.name} is its price instead. Use {fmtMoney(offer.price)} as its amount, or ask each time?
        </p>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={() => send(offer.input)}>Ask each time</button>
          <button type="button" className="btn btn-primary" onClick={() => send({ ...offer.input, amount: offer.price })}>Use {fmtMoney(offer.price)}</button>
        </div>
      </Sheet>
    );
  }
  return (
    <FormSheet
      title={existing ? `Edit ${existing.name}` : "Save a spending"}
      fields={savedFields(meals, categories)}
      validate={checkSaved}
      initial={
        existing
          ? { name: existing.name, amount: existing.amount ?? "", category: existing.category, aliases: existing.aliases.join(", "), meal: existing.mealName ?? NO_MEAL }
          : edit
      }
      onClose={onClose}
      onDelete={existing ? () => (write(savedSpendsApi.remove(existing.id), "Couldn’t save. Check your connection and try again."), onClose()) : undefined}
      onSubmit={(v) => {
        const input = toSavedInput(v, meals, existing);
        const meal = input.mealId ? meals.find((m) => m.id === input.mealId) : undefined;
        const price = meal ? priceToOffer(input.amount, meal.price) : null;
        if (meal && price != null) setOffer({ input, price, meal: meal.name });
        else send(input);
      }}
    />
  );
}

/**
 * Logging one: a tap logs it for today (read at the tap, so a screen left open past the day's
 * end logs to the new day); one with no amount asks for it first. The amount sheet is put on
 * the page body, so a parent with its own stacking (Home's composer) can't trap it.
 */
function useLogSaved(enabled: boolean, write: (w: Promise<WriteResult>) => void) {
  const [ask, setAsk] = useState<{ s: SavedSpend; date: string } | null>(null);
  const tap = (s: SavedSpend) => {
    if (!enabled) return;
    const date = logicalToday();
    if (s.amount == null) return setAsk((cur) => cur ?? { s, date });
    // Its amount was cleared since this screen loaded: nothing was written, so ask for it,
    // unless another amount sheet is already open (a late answer never replaces it).
    const w = savedSpendsApi.log(s.id, date).then((r) => (r.status === "missing_amount" && setAsk((cur) => cur ?? { s, date }), r));
    write(w);
  };
  const sheet = ask && createPortal(
    <FormSheet
      key={`${ask.s.id}:${ask.date}`}
      title={`Log ${ask.s.name}`}
      fields={[{ name: "amount", label: "Amount ($)", type: "number", step: "0.01", full: true }]}
      validate={(v) => (finite(v.amount) && Math.round(v.amount * 100) > 0 ? null : "Amount must be at least $0.01.")}
      initial={{ amount: "" }}
      onClose={() => setAsk(null)}
      onSubmit={(v) => {
        write(savedSpendsApi.log(ask.s.id, ask.date, Math.round((v.amount as number) * 100) / 100));
        setAsk(null);
      }}
    />,
    document.body,
  );
  return { tap, sheet };
}

const sub = (s: SavedSpend) => [s.category, s.amount == null ? "amount each time" : null, s.mealName ? `+ ${s.mealName}` : null].filter(Boolean).join(" · ");

/**
 * Finances > Spending's Saved section. A tap logs one for today (with Undo); search by name
 * and other names. `date` is null when an earlier month is shown: logging is for today, so
 * the list is hidden then. `draft` opens the form prefilled ("Save this" on an entry).
 */
export function SavedSpends({
  date, onDone, draft, onDraftClose,
}: {
  date: string | null;
  onDone: () => void;
  draft?: SavedDraft | null;
  onDraftClose?: () => void;
}) {
  const { rows, meals, failed, reload } = useSavedSpends();
  const { list: categories } = useOwnerList("spend");
  const [edit, setEdit] = useState<SavedSpend | SavedDraft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const after = async (write: Promise<WriteResult>, conflict = "Couldn’t save. Check your connection and try again.") => {
    setNotice(null);
    const out = (await write).status;
    if (out === "missing_amount") return void (await Promise.all([reload(), onDone()]));
    if (out === "conflict") setNotice(conflict);
    else if (out === "not_found") setNotice("That was deleted meanwhile.");
    else if (out !== "saved") setNotice("Couldn’t save. Check your connection and try again.");
    await Promise.all([reload(), onDone()]);
  };
  const { tap, sheet } = useLogSaved(date != null, (w) => void after(w));

  // Every typed word must match the name or one of the other names.
  const visible = useMemo(() => (rows ?? []).filter((s) => matchesSaved(s, query)), [rows, query]);

  const open = edit ?? draft ?? null;
  const closeForm = () => (edit ? setEdit(null) : onDraftClose?.());
  // Not tied to the list loading: "Save this" opens even if saved spendings couldn't be read.
  const form = open && <SavedSpendSheet edit={open} meals={meals} onClose={closeForm} write={(w, c) => void after(w, c)} />;

  const alert = notice && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>{notice}</p>;
  // Not loaded: a short line, so a failed read never hides the whole section.
  if (!rows) {
    const line = failed && date && <p role="alert" className="muted" style={{ fontSize: "var(--t-sm)", margin: 0 }}>Couldn&rsquo;t load saved spendings.</p>;
    return <>{line}{alert}{form}</>;
  }
  // An earlier month: no list, but "Save this" still works, and says why it didn't.
  if (!date) return <>{alert}{form}</>;
  // A secondary list beside the month's purchases: folded, its closed row naming what's saved.
  // The sheets stay outside the fold, so none lives inside a closed <details>.
  return (
    <>
      <Disclosure icon={<IconStar size={18} />} title="Saved" label="Saved spendings"
        summary={rows.length ? namesSummary(rows.map((s) => s.name)) : "None yet"}>
        {(rows.length > 4 || query) && (
          <input
            className="input"
            type="search"
            placeholder="Search saved spendings"
            aria-label="Search saved spendings"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        {rows.length > 0 && (visible.length ? (
          <div className={f.rows} aria-label="Saved spendings list">
            {visible.map((s) => (
              <div key={s.id} className="row">
                <button type="button" className="row-label saved-spend" onClick={() => tap(s)} aria-label={`Log ${s.name}`}>
                  <span className="cell-main">{s.name}</span>
                  <span className="cell-sub">{sub(s)}</span>
                </button>
                <span className="num">{s.amount == null ? "" : fmtMoney(s.amount)}</span>
                <button type="button" className="btn btn-sm" onClick={() => setEdit(s)} aria-label={`Edit ${s.name}`}>Edit</button>
              </div>
            ))}
          </div>
        ) : (
          <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>No saved spendings match “{query.trim()}”.</p>
        ))}
        {!rows.length && <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>Save what you buy often, then log it with one tap.</p>}
        <div className={f.actions}>
          <button type="button" className="btn btn-sm" onClick={() => setEdit(blank(categories))}>Add</button>
        </div>
      </Disclosure>
      {alert}
      {form}
      {sheet}
    </>
  );
}

/** Home: one chip per saved spending; a tap logs it for today. Nothing when there are none. */
export function SavedSpendChips() {
  const { rows, reload } = useSavedSpends();
  const { tap, sheet } = useLogSaved(true, async (w) => {
    const out = (await w).status;
    if (out === "not_found" || out === "missing_amount") await reload();
    if (out !== "saved" && out !== "missing_amount") showToast({ text: out === "not_found" ? "That saved spending was deleted." : "Failed", tone: "error" });
  });
  if (!rows?.length) return null;
  return (
    <>
      <div className="tab-chips saved-chips" role="group" aria-label="Log a saved spending">
        {rows.map((s) => (
          <button key={s.id} type="button" className="tab-chip" onClick={() => tap(s)} aria-label={`Log ${s.name}${s.mealName ? ` and ${s.mealName}` : ""}`}>
            {s.name}
            {s.amount != null && <span className="faint num"> {fmtMoney(s.amount)}</span>}
          </button>
        ))}
      </div>
      {sheet}
    </>
  );
}
