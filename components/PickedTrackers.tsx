"use client";

import css from "./GroupSheet.module.css";

/** The group's trackers at a glance, in its order, each with a tap to take it out. */
export function PickedTrackers({ members, titleOf, fromOf, onRemove }: {
  members: string[];
  titleOf: (card: string) => string;
  /** The other group a picked tracker moves from, if any. */
  fromOf: (card: string) => string | null;
  onRemove: (card: string) => void;
}) {
  return (
    <ul className={css.picks} aria-label="In the group">
      {members.map((id) => (
        <li key={id}>
          <button type="button" className={css.pickChip} aria-label={`Remove ${titleOf(id)} from the group`} onClick={() => onRemove(id)}>
            <span className={css.pickName}>
              {titleOf(id)}
              {fromOf(id) && <span className="cell-sub">from {fromOf(id)}</span>}
            </span>
            <span aria-hidden="true" className={css.pickX}>×</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
