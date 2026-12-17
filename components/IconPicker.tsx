"use client";

import { useEffect, useId, useRef, useState } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { GROUP_ICON_OPTIONS } from "@/lib/groupIconOptions";
import type { GroupIconName } from "@/lib/groupIconNames";
import { searchGroupIcons } from "@/lib/searchGroupIcons";
import css from "./IconPicker.module.css";

/** A searchable dropdown of the group icons: type what the group is for, or scroll, then pick. */
export function IconPicker({ value, onChange, labelId }: {
  value: string;
  onChange: (name: GroupIconName) => void;
  labelId: string;
}) {
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  // null: not typing, so the box shows the chosen icon's name.
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = searchGroupIcons(query ?? "");
  const chosen = GROUP_ICON_OPTIONS[value as GroupIconName]?.label ?? GROUP_ICON_OPTIONS.grid.label;

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function pick(name: GroupIconName) {
    onChange(name);
    setQuery(null);
    setOpen(false);
  }

  function show() {
    setOpen(true);
    setActive(Math.max(0, matches.indexOf(value as GroupIconName)));
  }

  return (
    <div className={css.picker}>
      <div className={css.box}>
        <span className={css.current} aria-hidden="true"><GroupIcon name={value} size={20} /></span>
        <input
          className="input"
          role="combobox"
          aria-labelledby={labelId}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${listId}-${matches[active]}` : undefined}
          placeholder="Search icons"
          value={query ?? chosen}
          onFocus={(e) => {
            e.currentTarget.select();
            show();
          }}
          onClick={() => { if (!open) show(); }}
          onBlur={() => {
            setOpen(false);
            setQuery(null);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) return show();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((i) => (matches.length ? (i + step + matches.length) % matches.length : 0));
            } else if (e.key === "Enter" && open) {
              // Enter picks; it must not also submit the sheet's form.
              e.preventDefault();
              if (matches[active]) pick(matches[active]);
            } else if (e.key === "Escape" && open) {
              // Close the list, not the sheet.
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              setQuery(null);
            }
          }}
        />
      </div>
      {open && (
        <ul ref={list} id={listId} role="listbox" aria-labelledby={labelId} className={css.list}>
          {matches.length === 0 && <li className={`faint ${css.empty}`}>No icon matches “{query}”</li>}
          {matches.map((name, i) => (
            <li
              key={name}
              id={`${listId}-${name}`}
              role="option"
              aria-selected={name === value}
              data-active={i === active}
              className={css.option}
              // Keeps focus in the box, so its blur doesn't close the list before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(name)}
            >
              <GroupIcon name={name} size={20} />
              <span>{GROUP_ICON_OPTIONS[name].label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
