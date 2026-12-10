"use client";

import { BANK_TAGS, toggleTag } from "@/lib/resumeBank";
import s from "./bank.module.css";

export function TagToggles({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  return (
    <span className={s.row} role="group" aria-label="Tags">
      {BANK_TAGS.map(({ tag, label }) => (
        <button key={tag} type="button" className={`btn btn-sm ${s.toggle}`} aria-pressed={tags.includes(tag)} onClick={() => onChange(toggleTag(tags, tag))}>
          {label}
        </button>
      ))}
    </span>
  );
}
