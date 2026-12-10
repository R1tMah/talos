import type { OnboardingStore } from "./types";

// TODO(multi-user backend): the server-side store. Swap it in for localOnboardingStore in
// onboardingStore.ts once these tables and functions exist. Shapes from the onboarding spec:
//
//   onboarding (one row per user)
//     user_id        uuid primary key default public.default_user_id() references auth.users(id)
//     step           text not null default 'season'
//                    check (step in ('season','tabs','first_log','notifications','done'))
//     path           text check (path in ('chat','connector'))   -- first-log path used
//     tabs           text[] not null default '{}'                 -- picked from the season's goals
//     first_log_at   timestamptz
//     nudge_hour     smallint check (nudge_hour between 0 and 23) -- null: no nudge
//     banner         text not null default 'unseen' check (banner in ('unseen','shown','dismissed'))
//     started_at     timestamptz not null default now()
//     done_at        timestamptz
//
//   onboarding_events (append-only)
//     id uuid primary key, user_id uuid (nullable: install_page_viewed happens signed out),
//     name text not null check (name in ('install_page_viewed','signed_up','season_created',
//       'tabs_set','first_log','notifications','second_path_banner')),
//     value jsonb, created_at timestamptz not null default now()
//
//   invites (owner-managed allowlist, no user_id: read only by a security definer function)
//     email citext primary key, code text unique, invited_at timestamptz, used_at timestamptz
//
// - getState: select from onboarding. No row and no entries means "season"; no row but
//   entries (the owner) means insert step 'done'.
// - checkInvite: an rpc callable signed out (anon), returning only invited / not_invited. The
//   real gate is server-side: a before-insert trigger on auth.users, or Supabase's
//   "before user created" auth hook, refusing emails not in invites. The UI check is a courtesy.
// - hasFirstEntry: the same head counts as the local store, which already run under RLS.
// - saveNudge: writes nudge_hour; the push tick gets a new "nudge" kind that sends at that hour
//   in the user's timezone when they have no entry for the logical day.
const notYet = () => Promise.reject(new Error("supabaseOnboardingStore isn't implemented yet"));

export const supabaseOnboardingStore: OnboardingStore = {
  getState: notYet,
  setStep: notYet,
  setPath: notYet,
  setTabs: notYet,
  logEvent: notYet,
  checkInvite: notYet,
  saveNudge: notYet,
  hasFirstEntry: notYet,
  recordFirstLog: notYet,
  setBanner: notYet,
};
