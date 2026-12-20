import type { ReactNode } from "react";
import { IconShare } from "@/components/Icons";
import type { StepIcon } from "@/lib/onboarding/installSteps";

const svg = (children: ReactNode, filled = false) => (
  <svg width={22} height={22} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke={filled ? "none" : "currentColor"} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

const lines = svg(<path d="M5 7h14M5 12h14M5 17h14" />);

const drawn: Record<Exclude<StepIcon, "app">, ReactNode> = {
  lines,
  menu: lines,
  dots: svg(<><circle cx="5.5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="18.5" cy="12" r="1.8" /></>, true),
  kebab: svg(<><circle cx="12" cy="5.5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="18.5" r="1.8" /></>, true),
  share: <IconShare size={22} />,
  more: svg(<><circle cx="12" cy="12" r="8.5" /><path d="M8.5 10.5 12 14l3.5-3.5" /></>),
  add: svg(<><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8.5v7M8.5 12h7" /></>),
  install: svg(<><rect x="3.5" y="4.5" width="17" height="12" rx="2" /><path d="M12 7.5v6M9.5 11 12 13.5 14.5 11M8.5 20h7" /></>),
  dock: svg(<><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M7 16.5h10" /></>),
  copy: svg(<><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>),
  open: svg(<><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>),
};

/** A step's icon, drawn like the control it names; `app` is Talos's own Home Screen tile. */
export function InstallStepIcon({ icon }: { icon: StepIcon }) {
  if (icon === "app") return <span className="ob-step-icon app" aria-hidden>T</span>;
  return <span className="ob-step-icon">{drawn[icon]}</span>;
}
