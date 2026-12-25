"use client";

import { AiAssistedScreen } from "@/components/AiAssistedScreen";
import { ApplicationsScreen } from "@/components/ApplicationsScreen";
import { BehavioralScreen } from "@/components/BehavioralScreen";
import { CallbacksScreen } from "@/components/CallbacksScreen";
import { ContactsScreen } from "@/components/contacts/ContactsScreen";
import { DocumentLibraryScreen } from "@/components/documents/library/DocumentLibraryScreen";
import { ExperiencesScreen } from "@/components/ExperiencesScreen";
import { JournalScreen } from "@/components/JournalScreen";
import { LeetCodeScreen } from "@/components/LeetCodeScreen";
import { LettersScreen } from "@/components/LettersScreen";
import { LiftsScreen } from "@/components/LiftsScreen";
import { LongTermRemindersScreen } from "@/components/LongTermReminders";
import { NutritionScreen } from "@/components/NutritionScreen";
import { OwnerOnly } from "@/components/OwnerOnly";
import { PortfolioScreen } from "@/components/PortfolioScreen";
import { PrepScreen } from "@/components/prep/PrepScreen";
import { ResumeTab } from "@/components/resume/ResumeTab";
import { SystemDesignScreen } from "@/components/SystemDesignScreen";
import { WeightScreen } from "@/components/WeightScreen";
import { customJournalOf } from "@/lib/customJournalCard";
import ChessPage from "../../chess/page";
import LearningPage from "../../learning/page";
import RunsPage from "../../runs/page";

/** A member card's own screen, the same one its card opens on its own: nothing is forked. */
export function GroupMember({ card }: { card: string }) {
  const journal = customJournalOf(card);
  if (journal) return <JournalScreen journal={{ id: journal }} />;
  switch (card) {
    case "weight": return <WeightScreen />;
    case "lifts": return <LiftsScreen />;
    case "nutrition": return <NutritionScreen tab="log" />;
    case "meals": return <NutritionScreen tab="library" show="meals" />;
    case "foods": return <NutritionScreen tab="library" show="foods" />;
    case "runs": return <RunsPage />;
    case "applications": return <ApplicationsScreen />;
    case "callbacks": return <CallbacksScreen />;
    case "leetcode": return <LeetCodeScreen />;
    case "sysdesign": return <SystemDesignScreen />;
    case "aiassisted": return <AiAssistedScreen />;
    case "behavioral": return <OwnerOnly tab="behavioral" back="/tabs"><BehavioralScreen /></OwnerOnly>;
    case "documents": return <DocumentLibraryScreen />;
    case "prep": return <PrepScreen />;
    case "contacts": return <ContactsScreen />;
    case "resume-base": return <ResumeTab section="base" />;
    case "resume-bank": return <ResumeTab section="bank" />;
    case "resume-templates": return <ResumeTab section="templates" />;
    case "resume-files": return <ResumeTab section="files" />;
    case "journal-all": return <JournalScreen journal="all" />;
    case "personal": return <JournalScreen journal="personal" />;
    case "journal": return <JournalScreen journal="journal" />;
    case "content": return <JournalScreen journal="content" />;
    case "experiences": return <ExperiencesScreen view="recs" />;
    case "experiences-done": return <ExperiencesScreen view="done" />;
    case "chess": return <ChessPage />;
    case "learning": return <OwnerOnly tab="learning" back="/tabs"><LearningPage /></OwnerOnly>;
    case "reminders": return <LongTermRemindersScreen />;
    case "letters": return <LettersScreen view="sealed" />;
    case "letters-opened": return <LettersScreen view="opened" />;
    case "portfolio": return <PortfolioScreen view="projects" />;
    case "portfolio-timeline": return <PortfolioScreen view="timeline" />;
    case "portfolio-experience": return <PortfolioScreen view="cards" />;
    default: return null;
  }
}
