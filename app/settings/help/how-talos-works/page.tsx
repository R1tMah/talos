"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconBook, IconChat, IconEye, IconGrid, IconHome, IconList, IconNodes, IconQuestion, IconShield, IconStar, IconTalos } from "@/components/Icons";
import { ScreenHeader } from "@/components/ui";
import { FLAGS } from "@/lib/flags";
import { HOW_TALOS_WORKS } from "@/lib/howTalosWorks";
import { useIsOwner } from "@/lib/useIsOwner";

const ICONS: Record<string, ReactNode> = {
  what: <IconTalos size={18} />,
  chat: <IconChat size={18} />,
  home: <IconHome size={18} />,
  dashboard: <IconGrid size={18} />,
  "by-hand": <IconList size={18} />,
  watch: <IconEye size={18} />,
  connect: <IconNodes size={18} />,
  data: <IconShield size={18} />,
  help: <IconQuestion size={18} />,
  owner: <IconStar size={18} />,
};

/**
 * Settings > Help > How Talos works: a short plain-language tour for a new user, one fold per
 * section. The first ("What Talos is") starts open: it's where a new reader begins.
 */
export default function HowTalosWorksPage() {
  const owner = useIsOwner();
  const sections = HOW_TALOS_WORKS.filter((s) =>
    s.gate === "owner" ? owner === true : s.gate === "watch" ? owner === true || FLAGS.betaWatch : true,
  );

  return (
    <main className="screen">
      <ScreenHeader title="How Talos works" back="/settings/help" />
      {sections.map((s, i) => (
        <Disclosure key={s.id} icon={ICONS[s.id] ?? <IconBook size={18} />} title={s.title} summary={s.summary} open={i === 0}>
          <div className="about-section">
            {s.body.map((p) => <p key={p}>{p}</p>)}
            {s.examples && (
              <ul>
                {s.examples.map((e) => <li key={e}>&ldquo;{e}&rdquo;</li>)}
              </ul>
            )}
            {s.id === "data" && <p><Link href="/privacy">Read the privacy page</Link></p>}
          </div>
        </Disclosure>
      ))}
    </main>
  );
}
