"use client";

import { LongTermRemindersScreen } from "@/components/LongTermReminders";
import { OwnerOnly } from "@/components/OwnerOnly";
import ChessPage from "../../chess/page";
import ExperiencesPage from "../../experiences/page";
import { InterviewsHub } from "../../interviews/InterviewsHub";
import { Journals } from "../../journals/Journals";
import LearningPage from "../../learning/page";
import LettersPage from "../../letters/page";
import NutritionPage from "../../nutrition/page";
import { Recruiting } from "../../recruiting/Recruiting";
import RunsPage from "../../runs/page";
import WeightPage from "../../weight/page";

/** A member card's own screen, the same one its card opens on its own: nothing is forked. */
export function GroupMember({ card }: { card: string }) {
  switch (card) {
    case "weight": return <WeightPage />;
    case "nutrition": return <NutritionPage />;
    case "runs": return <RunsPage />;
    case "chess": return <ChessPage />;
    case "experiences": return <ExperiencesPage />;
    case "letters": return <LettersPage />;
    case "learning": return <OwnerOnly tab="learning" back="/tabs"><LearningPage /></OwnerOnly>;
    case "reminders": return <LongTermRemindersScreen />;
    case "recruiting": return <Recruiting initial={null} />;
    case "interviews": return <InterviewsHub />;
    case "journals": return <Journals initial={null} />;
    default: return null;
  }
}
