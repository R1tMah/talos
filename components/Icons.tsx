import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 20, children, ...rest }: P) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconHome = (p: P) => (
  <Base {...p}>
    <path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1Z" />
  </Base>
);

export const IconChat = (p: P) => (
  <Base {...p}>
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4V5.5Z" />
  </Base>
);

/** The Talos logo (components/TalosAvatar.tsx) as a line icon: HUD ring, head and shoulders, eyes. */
export const IconTalos = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="10" strokeWidth={1.5} strokeDasharray="5.2 2.2 1.1 2.2" />
    <ellipse cx="12" cy="9.6" rx="3.4" ry="4.2" />
    <path d="M5.8 19.4C6.9 17.4 9.2 16.6 12 16.6s5.1.8 6.2 2.8" />
    <path d="M10.4 9.6h.9M12.7 9.6h.9" strokeWidth={1.4} />
  </Base>
);

export const IconGrid = (p: P) => (
  <Base {...p}>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
  </Base>
);

export const IconSliders = (p: P) => (
  <Base {...p}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Base>
);

export const IconCamera = (p: P) => (
  <Base {...p}>
    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9Z" />
    <circle cx="12" cy="13" r="3.25" />
  </Base>
);

export const IconArrowUp = (p: P) => (
  <Base {...p} strokeWidth={2}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Base>
);

export const IconSend = (p: P) => (
  <Base {...p} strokeWidth={1.85}>
    <path d="M21 3 14 21l-3.5-7.5L3 10 21 3Z" />
    <path d="M21 3 10.5 13.5" />
  </Base>
);

export const IconArrowDown = (p: P) => (
  <Base {...p} strokeWidth={2}>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </Base>
);

/** A list of places (the weather card's Locations). */
export const IconList = (p: P) => (
  <Base {...p}>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1" />
    <circle cx="4.5" cy="12" r="1" />
    <circle cx="4.5" cy="18" r="1" />
  </Base>
);

export const IconPlus = (p: P) => (
  <Base {...p} strokeWidth={2}>
    <path d="M12 5v14M5 12h14" />
  </Base>
);

export const IconInfo = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <circle cx="12" cy="7.75" r=".6" fill="currentColor" />
  </Base>
);

export const IconBack = (p: P) => (
  <Base {...p} strokeWidth={2}>
    <path d="M15 5l-7 7 7 7" />
  </Base>
);

export const IconChevron = (p: P) => (
  <Base size={16} className="chev" {...p} strokeWidth={2}>
    <path d="M9 5l7 7-7 7" />
  </Base>
);

export const IconX = (p: P) => (
  <Base {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Base>
);

export const IconCheck = (p: P) => (
  <Base size={14} {...p} strokeWidth={2.25}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Base>
);

export const IconAlert = (p: P) => (
  <Base size={14} {...p} strokeWidth={2.25}>
    <path d="M12 7v6M12 17h.01" />
  </Base>
);

export const IconQuestion = (p: P) => (
  <Base size={14} {...p} strokeWidth={2.25}>
    <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01" />
  </Base>
);

export const IconDumbbell = (p: P) => (
  <Base {...p}>
    <path d="M7 8v8M17 8v8M4.5 10v4M19.5 10v4M7 12h10" />
  </Base>
);

export const IconShare = (p: P) => (
  <Base {...p}>
    <path d="M12 15V4M8 8l4-4 4 4M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" />
  </Base>
);

export const IconMic = (p: P) => (
  <Base {...p}>
    <rect x="9" y="3.5" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
  </Base>
);

export const IconStop = (p: P) => (
  <Base {...p}>
    <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" />
  </Base>
);

export const IconArchive = (p: P) => (
  <Base {...p}>
    <rect x="3.5" y="4.5" width="17" height="4.5" rx="1" />
    <path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4" />
  </Base>
);

export const IconEye = (p: P) => (
  <Base {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </Base>
);

export const IconWallet = (p: P) => (
  <Base {...p}>
    <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h12a1 1 0 0 1 1 1v2" />
    <path d="M3.5 7.5v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-14a2 2 0 0 1-2-2Z" />
    <circle cx="16.5" cy="14" r="1.2" />
  </Base>
);

export const IconRefresh = (p: P) => (
  <Base {...p}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" />
  </Base>
);

export const IconPaperclip = (p: P) => (
  <Base {...p}>
    <path d="M20 11.5 12.6 18.9a5 5 0 0 1-7.1-7.1l7.8-7.8a3.3 3.3 0 0 1 4.7 4.7l-7.8 7.8a1.7 1.7 0 0 1-2.4-2.4l7.1-7.1" />
  </Base>
);

export const IconScale = (p: P) => (
  <Base {...p}>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M8.5 10.5a4.5 4.5 0 0 1 7 0" />
    <path d="M12 11l1.5-2" />
  </Base>
);

export const IconUtensils = (p: P) => (
  <Base {...p}>
    <path d="M7 4v6.5a2 2 0 0 0 2 2v7.5M11 4v6.5M9 4v4" />
    <path d="M17 4v16M17 4c2 0 2.5 3.5 2.5 6.5H17" />
  </Base>
);

export const IconRun = (p: P) => (
  <Base {...p}>
    <circle cx="14.5" cy="5.5" r="1.75" />
    <path d="M9.5 10.5 12 9l3 2.5 3-.5" />
    <path d="m12 9-2 5 3.5 2v4M10 14l-3.5 2.5" />
  </Base>
);

export const IconBriefcase = (p: P) => (
  <Base {...p}>
    <rect x="3.5" y="7.5" width="17" height="12" rx="2" />
    <path d="M9 7.5V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2" />
    <path d="M3.5 12.5h17" />
  </Base>
);

export const IconBook = (p: P) => (
  <Base {...p}>
    <path d="M4.5 5.5A2 2 0 0 1 6.5 4H12v16H6.5a2 2 0 0 0-2 2V5.5Z" />
    <path d="M19.5 5.5A2 2 0 0 0 17.5 4H12v16h5.5a2 2 0 0 1 2 2V5.5Z" />
  </Base>
);

export const IconStar = (p: P) => (
  <Base {...p}>
    <path d="m12 4 2.35 4.76 5.25.76-3.8 3.7.9 5.23L12 16l-4.7 2.45.9-5.23-3.8-3.7 5.25-.76L12 4Z" />
  </Base>
);

export const IconChess = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="7.5" r="2.75" />
    <path d="M9.5 11h5M10 11l-1.5 6.5h7L14 11" />
    <path d="M7 20h10l-1-2.5H8L7 20Z" />
  </Base>
);

export const IconCap = (p: P) => (
  <Base {...p}>
    <path d="m3 9.5 9-4 9 4-9 4-9-4Z" />
    <path d="M7 11.5v4.5c0 1.7 2.2 3 5 3s5-1.3 5-3v-4.5" />
    <path d="M21 9.5v5" />
  </Base>
);

export const IconHeart = (p: P) => (
  <Base {...p}>
    <path d="M12 20s-7.5-4.6-7.5-10.1A4.15 4.15 0 0 1 8.65 5.75c1.45 0 2.7.75 3.35 1.9.65-1.15 1.9-1.9 3.35-1.9a4.15 4.15 0 0 1 4.15 4.15C19.5 15.4 12 20 12 20Z" />
  </Base>
);

export const IconCalendar = (p: P) => (
  <Base {...p}>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
    <path d="M8 3.5v4M16 3.5v4M4 10h16" />
  </Base>
);

export const IconBell = (p: P) => (
  <Base {...p}>
    <path d="M6.5 15.5V10a5.5 5.5 0 0 1 11 0v5.5L19 17.5H5l1.5-2Z" />
    <path d="M10 17.5a2 2 0 0 0 4 0" />
  </Base>
);

export const IconMail = (p: P) => (
  <Base {...p}>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
    <path d="m4.5 7 7.5 5.5L19.5 7" />
  </Base>
);

export const IconGlobe = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5a12.5 12.5 0 0 1 0 17M12 3.5a12.5 12.5 0 0 0 0 17" />
  </Base>
);

export const IconCode = (p: P) => (
  <Base {...p}>
    <path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.5 6l-3 12" />
  </Base>
);

export const IconNodes = (p: P) => (
  <Base {...p}>
    <rect x="9.5" y="4" width="5" height="4" rx="1" />
    <rect x="4" y="16" width="5" height="4" rx="1" />
    <rect x="15" y="16" width="5" height="4" rx="1" />
    <path d="M12 8v4M6.5 16v-2a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v2" />
  </Base>
);

export const IconSparkles = (p: P) => (
  <Base {...p}>
    <path d="m12 4 1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6L12 4Z" />
    <path d="m18.5 15 .7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" />
  </Base>
);

export const IconFile = (p: P) => (
  <Base {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </Base>
);

export const IconClock = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Base>
);

export const IconUser = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20a7 7 0 0 1 14 0" />
  </Base>
);

export const IconFolder = (p: P) => (
  <Base {...p}>
    <path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
  </Base>
);

export const IconText = (p: P) => (
  <Base {...p}>
    <path d="M4.5 6h15M4.5 10h15M4.5 14h15M4.5 18h9" />
  </Base>
);

export const IconFlag = (p: P) => (
  <Base {...p}>
    <path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11" />
  </Base>
);

export const IconIdCard = (p: P) => (
  <Base {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="11" r="2" />
    <path d="M5.8 16a3.4 3.4 0 0 1 6.4 0M14.5 10h4M14.5 13.5h3" />
  </Base>
);

export const IconNote = (p: P) => (
  <Base {...p}>
    <path d="M6 3.5h9l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1-1.5Z" />
    <path d="m9 15.5 1-3 5-5 2 2-5 5-3 1Z" />
  </Base>
);

export const IconBarChart = (p: P) => (
  <Base {...p}>
    <path d="M4 20h16M7 16.5V11M12 16.5V6M17 16.5v-8" />
  </Base>
);

export const IconLink = (p: P) => (
  <Base {...p}>
    <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
  </Base>
);

export const IconEyeOff = (p: P) => (
  <Base {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
    <path d="M4 4l16 16" />
  </Base>
);

export const IconShield = (p: P) => (
  <Base {...p}>
    <path d="M12 3.5 19 6v5.5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6Z" />
  </Base>
);

export const IconKey = (p: P) => (
  <Base {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 8.5-8.5M16.5 6.5l2.5 2.5M14 9l2 2" />
  </Base>
);

export const IconDownload = (p: P) => (
  <Base {...p}>
    <path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14" />
  </Base>
);

export const IconPencil = (p: P) => (
  <Base {...p}>
    <path d="M15.5 5.5l3 3M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" />
  </Base>
);
