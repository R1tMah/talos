"use client";

import { useContext } from "react";
import { toggleTag } from "@/lib/resumeBank";
import { BaseTagsContext } from "./BaseTagsContext";
import s from "./bank.module.css";

/** One toggle per live base, by its name: which bases this item is meant for. Tags of removed bases are kept as they are. */
export function TagToggles({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const bases = useContext(BaseTagsContext);
  if (!bases.length) return null;
  const order = bases.map((b) => b.key);
  return (
    <span className={s.row} role="group" aria-label="Meant for these bases">
      {bases.map(({ key, label }) => (
        <button key={key} type="button" className={`btn btn-sm ${s.toggle}`} aria-pressed={tags.includes(key)} onClick={() => onChange(toggleTag(tags, key, order))}>
          {label}
        </button>
      ))}
    </span>
  );
}
