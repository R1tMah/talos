"use client";

import { GroupIcon } from "@/components/GroupIcon";
import { IconChevron } from "@/components/Icons";
import { SectionTitle } from "@/components/ui";
import { groupableCard } from "@/lib/groupableCards";
import { entryPointLine } from "@/lib/recruiting/overview/entryPointLine";
import type { TabKey } from "@/lib/tabs";
import { TRACKER_INFO } from "@/lib/TRACKER_INFO";
import s from "./overview.module.css";

/** The group's trackers as a short list of rows: tapping one switches the group to it. */
export function OverviewEntryPoints({ cards, titleOf, onOpen }: {
  cards: readonly string[];
  titleOf: (card: string) => string;
  onOpen: (card: string) => void;
}) {
  if (!cards.length) return null;
  return (
    <section className={s.section} aria-label="Open">
      <SectionTitle>Open</SectionTitle>
      <div className={`card ${s.list}`}>
        {cards.map((card) => {
          // The pickers' icons, so Callbacks doesn't wear Applications' briefcase in the same list.
          const icon = TRACKER_INFO[card as TabKey]?.icon ?? groupableCard(card)?.icon;
          const line = entryPointLine(card);
          return (
            <button key={card} type="button" className={s.row} onClick={() => onOpen(card)}>
              {icon && <span aria-hidden="true" className={s.chev}><GroupIcon name={icon} /></span>}
              <span className={s.text}>
                <span className={s.title}>{titleOf(card)}</span>
                {line && <span className={s.sub}>{line}</span>}
              </span>
              <IconChevron size={16} className={s.chev} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
