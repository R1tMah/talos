import { NEWSLETTER_PRESETS } from "@/lib/watch/newsletterPresets";
import type { WatchKind } from "@/lib/watch/types";

const list = (v: unknown) => String(v ?? "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const str = (v: unknown) => String(v ?? "").trim();

/**
 * What's missing or wrong in a source's form values, or null when it can be saved. New sources
 * start blank, so this is what stops one going in without what its kind needs to fetch.
 */
export function sourceProblem(kind: WatchKind, v: Record<string, unknown>): string | null {
  if (!str(v.title)) return "Name is required.";
  const every = Number(v.every);
  if (kind !== "transit" && (!Number.isInteger(every) || every < 15 || every > 1440)) return "Update every 15 to 1440 minutes.";
  if (kind === "espn_news" && !str(v.league)) return "Pick a league.";
  if ((kind === "espn_news" || kind === "headlines") && !(Number(v.limit) >= 1 && Number(v.limit) <= 50)) return "Show 1 to 50 headlines.";
  if (kind === "headlines") {
    if (!v.hn && !list(v.feeds).length) return "Turn on Hacker News or add a site link.";
    if (list(v.feeds).some((f) => !/^https?:\/\/\S+$/.test(f))) return "Each link must start with http:// or https://.";
  }
  if (kind === "jobs" && !list(v.categories).length) return "Add at least one role.";
  // A preset by name, or the page a source from before the presets already had.
  if (kind === "newsletter" && !NEWSLETTER_PRESETS.some((p) => p.name === v.edition) && !/^https:\/\/\S+$/.test(str(v.edition))) {
    return "Pick a newsletter.";
  }
  // Without the place fields (an existing card's places are set in Locations), there's nothing to check.
  if (kind === "weather" && v.place !== undefined) {
    if (!str(v.place)) return "Pick a place.";
    if (!(str(v.lat) && str(v.lon) && Math.abs(Number(v.lat)) <= 90 && Math.abs(Number(v.lon)) <= 180)) return "Latitude and longitude are required.";
  }
  if (kind === "transit") {
    if (!str(v.route)) return "Route is required.";
    if (![v.b_board, v.b_dest, v.a_board, v.a_dest].every((x) => str(x))) return "Each direction needs a stop and a destination.";
    if (!(Number(v.shown) >= 1 && Number(v.shown) <= 6)) return "Show 1 to 6 departures.";
    if (!(Number(v.walk || 0) >= 0 && Number(v.walk || 0) <= 120)) return "Walk to stop: 0 to 120 minutes.";
  }
  return null;
}
