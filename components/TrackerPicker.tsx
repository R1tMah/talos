"use client";

import type { PickerSection } from "@/lib/trackerPickerSections";
import css from "./GroupSheet.module.css";

/**
 * Every tracker the user has, by where it is now, with a checkbox each: checked ones are in the
 * group. A picked tracker from another group says it moves; one unpicked from this group says where it goes.
 */
export function TrackerPicker({ sections, picked, onToggle }: {
  sections: PickerSection[];
  picked: ReadonlySet<string>;
  onToggle: (card: string, on: boolean) => void;
}) {
  return (
    <>
      {sections.map((s) => (
        <fieldset key={s.key} className={css.section}>
          <legend className="label">{s.label}</legend>
          {s.trackers.map((t) => {
            const on = picked.has(t.id);
            return (
              <label key={t.id} className={css.pick}>
                <input type="checkbox" checked={on} onChange={(e) => onToggle(t.id, e.target.checked)} />
                <span>
                  {t.title}
                  {on && t.from && <span className="cell-sub">Moves here from {t.from}</span>}
                  {!on && s.own && <span className="cell-sub">Goes back on your dashboard</span>}
                </span>
              </label>
            );
          })}
        </fieldset>
      ))}
    </>
  );
}
