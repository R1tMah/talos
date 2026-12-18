"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fmtClock } from "@/lib/date";
import { FLAGS } from "@/lib/flags";
import { isDoubleTap } from "@/lib/isDoubleTap";
import { rememberPage } from "@/lib/lastPage";
import { useDesktopSetup } from "@/lib/onboarding/useDesktopSetup";
import { useWorkoutClock } from "@/lib/workoutClock";
import { useNavItems } from "./useNavItems";
import { IconDumbbell, IconEye, IconHome, IconSliders, IconChat, IconWallet } from "./Icons";

/** Main tabs in bar order; SwipeNav moves between neighbours. useNavItems drops the ones switched off. */
export const NAV_ITEMS = [
  { href: "/tabs", label: "Home", Icon: IconHome, match: (p: string) => p.startsWith("/tabs"), primary: true },
  { href: "/chat", label: "Quick log", Icon: IconChat, match: (p: string) => p === "/chat" },
  { href: "/workout", label: "Workout", Icon: IconDumbbell, match: (p: string) => p.startsWith("/workout") },
  { href: "/watch", label: "Watch", Icon: IconEye, match: (p: string) => p.startsWith("/watch") },
  { href: "/finances", label: "Finances", Icon: IconWallet, match: (p: string) => p.startsWith("/finances") },
  { href: "/settings", label: "Settings", Icon: IconSliders, match: (p: string) => p.startsWith("/settings") },
].filter((i) => i.href !== "/workout" || FLAGS.workout);

/** Elapsed time from the stored start timestamp; the interval only triggers re-renders. */
function useElapsed(startedAt: number | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt == null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return startedAt == null ? null : fmtClock((now - startedAt) / 1000);
}

export function TabBar() {
  const path = usePathname();
  const elapsed = useElapsed(useWorkoutClock().startedAt ?? undefined);
  const items = useNavItems();
  const hidden = path === "/login" || path === "/privacy" || path === "/terms" || path === "/onboarding";
  const { active: settingsDot } = useDesktopSetup(!hidden && !path.startsWith("/oauth"));
  const lastTap = useRef<{ href: string; at: number } | null>(null);
  useEffect(() => rememberPage(path), [path]);
  useEffect(() => {
    lastTap.current = null;
  }, [path]);

  if (hidden) return null;

  return (
    <nav className="tabbar" aria-label="Main">
      {items.map(({ href, label, Icon, match, primary }) => {
        const active = match(path);
        const live = href === "/workout" && elapsed != null;
        const dot = live || (href === "/settings" && settingsDot);
        return (
          <Link
            prefetch={false}
            key={href}
            href={href}
            className={`${primary ? "primary" : ""}${live ? " live" : ""}${href === "/finances" ? " tab-finances" : ""}`}
            aria-current={active ? "page" : undefined}
            aria-label={live ? `Workout in progress, ${elapsed}` : dot ? "Settings, setup suggestions" : undefined}
            onClick={(e) => {
              const now = Date.now();
              if (isDoubleTap(lastTap.current, href, active, now)) {
                lastTap.current = null;
                e.preventDefault();
                window.location.reload();
                return;
              }
              lastTap.current = active ? { href, at: now } : null;
            }}
          >
            <span className="tab-icon">
              <Icon size={22} />
              {dot && <span className="tab-dot" aria-hidden />}
            </span>
            <span className={`tab-label${live ? " num" : ""}`}>{live ? elapsed : label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
