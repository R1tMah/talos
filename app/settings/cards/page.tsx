"use client";

import Link from "next/link";
import { IconChevron } from "@/components/Icons";
import { ScreenHeader } from "@/components/ui";
import { shownRows } from "@/lib/homeCards";
import { useHomeCards } from "@/lib/homeCardsData";
import { useIsOwner } from "@/lib/useIsOwner";
import { visibleHomeCards } from "@/lib/visibleHomeCards";

/** Settings > Dashboard cards: every TALOS card, with how many of its rows are showing; tap one to pick. */
export default function HomeCardsPage() {
  const { config, failed } = useHomeCards();
  const owner = useIsOwner();
  return (
    <main className="screen">
      <ScreenHeader title="Dashboard cards" back="/settings/app" />
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        Pick what each card on Home shows under its big number.
      </p>
      <div className="card list">
        {visibleHomeCards(owner).map((c) => {
          const on = shownRows(c.key, config).size;
          return (
            <Link key={c.key} href={`/settings/cards/${c.key}`} className="row">
              <span className="row-label">{c.title}</span>
              <span className="row-value num">
                {config ? `${on} of ${c.rows.length}${config[c.key] ? "" : " (default)"}` : ""}
              </span>
              <IconChevron />
            </Link>
          );
        })}
      </div>
      {failed && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>Couldn&rsquo;t load or save your picks.</p>}
    </main>
  );
}
