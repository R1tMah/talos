import {
  IconBell, IconBook, IconBriefcase, IconCalendar, IconCap, IconChess, IconCode, IconDumbbell, IconGlobe,
  IconGrid, IconHome, IconList, IconMail, IconNodes, IconRun, IconScale, IconSparkles, IconStar, IconUtensils, IconWallet,
} from "./Icons";
import type { GroupIconName } from "@/lib/groupIconNames";

const ICONS: Record<GroupIconName, typeof IconGrid> = {
  grid: IconGrid, scale: IconScale, dumbbell: IconDumbbell, utensils: IconUtensils, run: IconRun,
  briefcase: IconBriefcase, book: IconBook, star: IconStar, chess: IconChess, cap: IconCap,
  calendar: IconCalendar, bell: IconBell, mail: IconMail, globe: IconGlobe, code: IconCode,
  nodes: IconNodes, sparkles: IconSparkles, wallet: IconWallet, list: IconList, home: IconHome,
};

/** A group's icon by its stored name; an unknown name falls back to the grid. */
export function GroupIcon({ name, size = 22 }: { name: string; size?: number }) {
  const Icon = ICONS[name as GroupIconName] ?? IconGrid;
  return <Icon size={size} />;
}
