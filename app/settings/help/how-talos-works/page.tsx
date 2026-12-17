"use client";

import Link from "next/link";
import { IconChevron } from "@/components/Icons";
import { ScreenHeader } from "@/components/ui";
import { FLAGS } from "@/lib/flags";
import { HOW_TALOS_WORKS } from "@/lib/howTalosWorks";
import { useIsOwner } from "@/lib/useIsOwner";

/** Settings > Help > How Talos works: a short plain-language tour for a new user. */
export default function HowTalosWorksPage() {
  const owner = useIsOwner();
  const sections = HOW_TALOS_WORKS.filter((s) =>
    s.gate === "owner" ? owner === true : s.gate === "watch" ? owner === true || FLAGS.betaWatch : true,
  );

  return (
    <main className="screen">
      <ScreenHeader title="How Talos works" back="/settings/help" />
      {sections.map((s, i) => (
        <details key={s.id} className="card archived-acc about-acc" open={i === 0}>
          <summary>
            <span className="label">{s.title}</span>
            <IconChevron />
          </summary>
          <div className="about-section about-acc-body">
            {s.body.map((p) => <p key={p}>{p}</p>)}
            {s.examples && (
              <ul>
                {s.examples.map((e) => <li key={e}>&ldquo;{e}&rdquo;</li>)}
              </ul>
            )}
            {s.id === "data" && <p><Link href="/privacy">Read the privacy page</Link></p>}
          </div>
        </details>
      ))}
    </main>
  );
}
