"use client";

// The settings form for a Watch source: the same few fields the adapter reads, laid
// out per kind. Lists are typed comma-separated (feeds one per line).

import { useState } from "react";
import { FormSheet, type Field } from "@/components/FormSheet";
import { CalendarForm } from "./Calendar";
import { DeleteSourceSheet } from "./DeleteSourceSheet";
import { NEWSLETTER_PRESETS } from "@/lib/watch/newsletterPresets";
import { sourceProblem } from "./sourceProblem";
import { TeamForm } from "./TeamForm";
import { WeatherAddForm } from "./WeatherAddForm";
import type { SourceInput, WatchSource } from "@/lib/watch/data";
import type { CalendarConfig, HeadlinesConfig, JobsConfig, NewsConfig, NewsletterConfig, TeamConfig, TransitConfig, WatchKind, WeatherConfig } from "@/lib/watch/types";

export const LEAGUES: Record<string, string> = {
  nba: "basketball", wnba: "basketball", nfl: "football", "college-football": "football", mlb: "baseball", nhl: "hockey",
  "eng.1": "soccer", "usa.1": "soccer",
};

export const KIND_LABELS: Partial<Record<WatchKind, string>> = {
  espn_team: "Team", espn_news: "Sports headlines", headlines: "Tech headlines", jobs: "Job postings", weather: "Weather", transit: "Boston MBTA",
  newsletter: "Newsletter", calendar: "Google Calendar",
};

/**
 * Starting settings for a source added from the form: blank, so nothing of anyone else's
 * carries into a new account. An empty timezone is filled with the user's own (newSource);
 * weather's "auto" is the picked place's own.
 */
export const DEFAULTS: Partial<Record<WatchKind, { title: string; every: number; config: object }>> = {
  espn_team: { title: "Team", every: 30, config: { sport: "", league: "", team: "" } satisfies TeamConfig },
  espn_news: { title: "Sports", every: 60, config: { sport: "", league: "", limit: 15 } satisfies NewsConfig },
  headlines: { title: "Headlines", every: 60, config: { hn: false, feeds: [], limit: 15 } satisfies HeadlinesConfig },
  jobs: { title: "Jobs", every: 240, config: { categories: [], locations: [], exclude: [] } satisfies JobsConfig },
  calendar: { title: "Calendar", every: 120, config: { calendars: [], timezone: "", days: 7 } satisfies CalendarConfig },
  newsletter: { title: "Newsletter", every: 60, config: { url: "", markets: true } satisfies NewsletterConfig },
  weather: { title: "Weather", every: 30, config: { place: "", timezone: "auto" } satisfies Partial<WeatherConfig> },
  transit: {
    title: "Train", every: 15,
    config: {
      route: "", timezone: "", switch_at: "12:00",
      before_switch: { label: "", board_stop: "", destination: "" }, after_switch: { label: "", board_stop: "", destination: "" },
      departures_shown: 3, show_alerts_for: "", manual_flip_toggle: true, cache_seconds: 20,
    } satisfies TransitConfig,
  },
};

type Values = Record<string, unknown>;
const list = (v: unknown) => String(v ?? "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const str = (v: unknown) => String(v ?? "").trim();

function fieldsFor(kind: WatchKind): Field[] {
  const common: Field[] = [{ name: "title", label: "Name" }];
  const every: Field = { name: "every", label: "Update every (minutes, automatic updates paused)", type: "number" };
  const show: Field = { name: "enabled", label: "Show on Watch", type: "toggle" };
  switch (kind) {
    case "espn_news":
      return [...common, { name: "league", label: "League", type: "select", options: Object.keys(LEAGUES), placeholder: "Pick a league" },
        { name: "limit", label: "Headlines", type: "number" }, every, show];
    case "headlines":
      return [...common, { name: "hn", label: "Hacker News front page", type: "toggle" },
        { name: "feeds", label: "News site links (RSS), one per line", type: "textarea", placeholder: "https://www.theverge.com/rss/index.xml" },
        { name: "limit", label: "Headlines per site", type: "number" }, every, show];
    case "jobs":
      return [...common,
        { name: "categories", label: "Roles", full: true, placeholder: "Software, AI/ML/Data, Quant, Product, Hardware" },
        { name: "locations", label: "Locations (blank = anywhere)", full: true, placeholder: "Boston, NYC, Remote" },
        { name: "us_only", label: "US only", type: "toggle" },
        { name: "bachelors", label: "Leave out Master's/PhD roles", type: "toggle" },
        { name: "exclude", label: "Leave out titles with", full: true, placeholder: "Senior, Clearance" }, every, show];
    case "newsletter":
      return [...common,
        { name: "edition", label: "Newsletter", type: "select", options: NEWSLETTER_PRESETS.map((p) => p.name), placeholder: "Pick a newsletter", full: true },
        { name: "markets", label: "Markets numbers (Morning Brew)", type: "toggle" }, every, show];
    case "weather":
      return [...common, { name: "place", label: "Place" }, { name: "lat", label: "Latitude", type: "number", optional: true },
        { name: "lon", label: "Longitude", type: "number", optional: true }, every, show];
    case "transit":
      return [...common,
        { name: "route", label: "Route (MBTA id)", placeholder: "Red, Orange, Green-B" }, { name: "switch_at", label: "Switch direction at", type: "time" },
        { name: "b_label", label: "Morning label", full: true }, { name: "b_board", label: "Board at" }, { name: "b_dest", label: "Toward" },
        { name: "a_label", label: "Afternoon label", full: true }, { name: "a_board", label: "Board at" }, { name: "a_dest", label: "Toward" },
        { name: "shown", label: "Departures shown", type: "number" },
        { name: "walk", label: "Walk to stop (min)", type: "number", optional: true }, { name: "flip", label: "Flip button", type: "toggle" }, show];
    default:
      return [...common, show];
  }
}

function toValues(s: Pick<WatchSource, "kind" | "title" | "config" | "enabled" | "everyMinutes">): Values {
  const c = s.config as Record<string, unknown>;
  const base = { title: s.title, enabled: s.enabled, every: s.everyMinutes };
  switch (s.kind) {
    case "espn_news": return { ...base, league: c.league, limit: c.limit };
    case "headlines": return { ...base, hn: c.hn, feeds: (c.feeds as string[]).join("\n"), limit: c.limit };
    case "jobs": {
      const j = c as unknown as JobsConfig;
      return { ...base, categories: j.categories.join(", "), locations: j.locations.join(", "), exclude: j.exclude.join(", "), us_only: j.us_only, bachelors: j.bachelors };
    }
    case "weather": return { ...base, place: c.place, lat: c.lat, lon: c.lon };
    // A source from before the presets keeps its own page, shown as its own choice.
    case "newsletter": return { ...base, edition: NEWSLETTER_PRESETS.find((p) => p.url === c.url)?.name ?? c.url, markets: c.markets };
    case "transit": {
      const t = c as unknown as TransitConfig;
      return {
        ...base, route: t.route, switch_at: t.switch_at, shown: t.departures_shown, flip: t.manual_flip_toggle, walk: t.walk_minutes ?? 0,
        b_label: t.before_switch.label, b_board: t.before_switch.board_stop, b_dest: t.before_switch.destination,
        a_label: t.after_switch.label, a_board: t.after_switch.board_stop, a_dest: t.after_switch.destination,
      };
    }
    default: return base;
  }
}

/** Form values back to settings; keeps any setting the form doesn't show. */
function fromValues(kind: WatchKind, prev: Record<string, unknown>, v: Values): SourceInput {
  const base = { title: str(v.title), enabled: Boolean(v.enabled), everyMinutes: Number(v.every) || 30 };
  switch (kind) {
    case "espn_news": return { ...base, config: { ...prev, league: v.league, sport: LEAGUES[v.league as string], limit: Number(v.limit) } };
    case "headlines": return { ...base, config: { ...prev, hn: Boolean(v.hn), feeds: list(v.feeds), limit: Number(v.limit) } };
    case "jobs": return { ...base, config: { ...prev, categories: list(v.categories), locations: list(v.locations), exclude: list(v.exclude),
      us_only: Boolean(v.us_only), bachelors: Boolean(v.bachelors) } };
    // Without the place fields (an existing card's places are set in Locations), the places stay as they are.
    case "weather": return { ...base, config: v.place === undefined ? prev : { ...prev, place: str(v.place), lat: Number(v.lat), lon: Number(v.lon) } };
    case "newsletter": {
      const preset = NEWSLETTER_PRESETS.find((p) => p.name === v.edition);
      // The name follows the pick while it's still the generic one.
      const title = preset && base.title === DEFAULTS.newsletter!.title ? preset.name : base.title;
      return { ...base, title, config: { ...prev, url: preset?.url ?? str(v.edition), markets: Boolean(v.markets) && (preset?.markets ?? true) } };
    }
    case "transit": return {
      ...base, everyMinutes: 15,
      config: {
        ...prev, route: str(v.route), show_alerts_for: str(v.route), switch_at: str(v.switch_at), departures_shown: Number(v.shown), manual_flip_toggle: Boolean(v.flip),
        walk_minutes: Number(v.walk) || 0,
        before_switch: { label: str(v.b_label), board_stop: str(v.b_board), destination: str(v.b_dest) },
        after_switch: { label: str(v.a_label), board_stop: str(v.a_board), destination: str(v.a_dest) },
      },
    };
    default: return { ...base, config: prev };
  }
}

export function SourceForm({
  source, onSubmit, onClose, onDelete, onHide, onLocations,
}: {
  source: Pick<WatchSource, "kind" | "title" | "config" | "enabled" | "everyMinutes"> & { id?: string };
  onSubmit: (v: SourceInput) => void;
  onClose: () => void;
  /** Deletes the source for good, after the form asks (DeleteSourceSheet). Offered only when editing one. */
  onDelete?: () => void;
  /** Hides the source instead, the reversible choice the delete question offers. */
  onHide?: () => void;
  /** Weather: opens the card's Locations list, which then picks the place in place of the fields here. */
  onLocations?: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const askDelete = source.id && onDelete ? () => setDeleting(true) : undefined;

  // Asking replaces the form rather than stacking a second sheet on it; Cancel comes back.
  if (deleting && onDelete) {
    return <DeleteSourceSheet source={source} busy={false} onCancel={() => setDeleting(false)} onHide={onHide} onDelete={onDelete} />;
  }
  // The calendar picks from the Google account's own calendar list.
  if (source.kind === "calendar") return <CalendarForm source={source} onSubmit={onSubmit} onClose={onClose} onDelete={askDelete} />;
  // A team picks its players from the live roster.
  if (source.kind === "espn_team") return <TeamForm source={source} onSubmit={onSubmit} onClose={onClose} onDelete={askDelete} />;
  // A new weather source starts from a place search, not typed coordinates.
  if (source.kind === "weather" && !source.id) return <WeatherAddForm source={source} onSubmit={onSubmit} onClose={onClose} />;
  return (
    <FormSheet
      title={source.id ? `${source.title} settings` : `Add ${KIND_LABELS[source.kind]?.toLowerCase() ?? "to Watch"}`}
      fields={onLocations ? fieldsFor(source.kind).filter((f) => !["place", "lat", "lon"].includes(f.name)) : fieldsFor(source.kind)}
      extra={onLocations && { label: "Locations", run: onLocations }}
      initial={toValues(source)}
      validate={(v) => sourceProblem(source.kind, v)}
      onClose={onClose}
      onDelete={askDelete}
      onSubmit={(v) => onSubmit(fromValues(source.kind, source.config, v))}
    />
  );
}
