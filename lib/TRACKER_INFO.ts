import type { GroupIconName } from "./groupIconNames";
import type { TabKey } from "./tabs";

/**
 * What each tracker switch is, for the pickers (onboarding's, Settings > Trackers): an icon drawn by
 * components/GroupIcon.tsx and one plain line on what it keeps. The icons follow the tracker's Home
 * card (lib/groupableCards.ts), except Callbacks, which would otherwise wear Applications' briefcase
 * in the same list.
 */
export const TRACKER_INFO: Record<TabKey, { icon: GroupIconName; description: string }> = {
  weight: { icon: "scale", description: "Daily weigh-ins, weekly averages and a chart." },
  nutrition: { icon: "utensils", description: "Calories and protein each day, with saved meals and foods." },
  lifts: { icon: "dumbbell", description: "Workouts imported from Liftoff or Hevy, and each lift's progress." },
  runs: { icon: "run", description: "Distance, time and pace for each run, and weekly mileage." },
  applications: { icon: "briefcase", description: "Jobs you've applied to and their status, plus a to-apply list." },
  callbacks: { icon: "calendar", description: "Recruiter calls, assessments and interviews, and how they went." },
  prep: { icon: "calendar", description: "What you do to get ready for interviews, and for how long." },
  contacts: { icon: "list", description: "Recruiters, referrals and people you meet, with follow-ups." },
  resume: { icon: "list", description: "Your resumes and the documents you send with applications." },
  leetcode: { icon: "code", description: "Problems you've worked on, with time, hints and a redo queue." },
  sysdesign: { icon: "nodes", description: "Notes from mock system design rounds." },
  aiassisted: { icon: "sparkles", description: "Notes from mock coding rounds where an AI assistant is allowed." },
  behavioral: { icon: "star", description: "Mock behavioral rounds with questions written for the role." },
  personal: { icon: "book", description: "Journal entries in your own words." },
  chess: { icon: "chess", description: "Your chess.com games and ratings, with notes on games." },
  learning: { icon: "cap", description: "Curriculums for a topic, studied one lesson at a time." },
  experiences: { icon: "star", description: "Things people recommend, and the ones you've done." },
  github: { icon: "code", description: "Your commits, read live from GitHub." },
  talos: { icon: "list", description: "Your list of changes to make to Talos." },
};
