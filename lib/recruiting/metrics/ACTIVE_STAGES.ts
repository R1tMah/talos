import type { ActiveStage } from "./RecruitingCounts";

/** The open stages in pipeline order, with the word a row says after "Active, ". */
export const ACTIVE_STAGES: readonly (readonly [ActiveStage, string])[] = [
  ["saved", "saved"],
  ["applied", "applied"],
  ["assessment", "assessment"],
  ["interview", "interview"],
  ["offer", "offer"],
  ["unclassified", "no stage yet"],
];
