// The tool registry: one entry per tool, defining what the model sees, the checks
// code runs on what it proposes, and how a checked proposal is committed.
//
// The model only picks a tool and copies what the owner wrote. Everything here is
// code: name resolution against the database, range checks, verbatim guards, the
// write (through the same database functions the tabs use), and the card text.

import type Anthropic from "@anthropic-ai/sdk";
import { NO_MATCH } from "./tools/NO_MATCH";
import type { ToolDef } from "./tools/ToolDef";
import { WRITE_TOOLS } from "./tools/WRITE_TOOLS";
import { addEvent } from "./tools/calendar/addEvent";
import { saveEod } from "./tools/eod/saveEod";
import { addExperience } from "./tools/experiences/addExperience";
import { completeExperience } from "./tools/experiences/completeExperience";
import { applyFoodUpdate } from "./tools/food/applyFoodUpdate";
import { logFood } from "./tools/food/logFood";
import { logFoodEstimate } from "./tools/food/logFoodEstimate";
import { logSavedMeal } from "./tools/food/logSavedMeal";
import { saveFood } from "./tools/food/saveFood";
import { saveMeal } from "./tools/food/saveMeal";
import { updateMeal } from "./tools/food/updateMeal";
import { importLiftoff } from "./tools/health/importLiftoff";
import { logRun } from "./tools/health/logRun";
import { logWeight } from "./tools/health/logWeight";
import { updateWeight } from "./tools/health/updateWeight";
import { logLeetcode } from "./tools/leetcode/logLeetcode";
import { addNote } from "./tools/notes/addNote";
import { portfolioAddCard } from "./tools/portfolio/portfolioAddCard";
import { portfolioAddProject } from "./tools/portfolio/portfolioAddProject";
import { portfolioSetHidden } from "./tools/portfolio/portfolioSetHidden";
import { portfolioSetMonth } from "./tools/portfolio/portfolioSetMonth";
import { addApplication } from "./tools/recruiting/addApplication";
import { applyApplicationUpdate } from "./tools/recruiting/applyApplicationUpdate";
import { logCallback } from "./tools/recruiting/logCallback";
import { planApplication } from "./tools/recruiting/planApplication";
import { updateApplication } from "./tools/recruiting/updateApplication";
import { addLongTermReminder } from "./tools/reminders/addLongTermReminder";
import { addReminder } from "./tools/reminders/addReminder";
import { addSubscription } from "./tools/spending/addSubscription";
import { cancelSubscription } from "./tools/spending/cancelSubscription";
import { logSavedSpend } from "./tools/spending/logSavedSpend";
import { logSpending } from "./tools/spending/logSpending";

export const TOOLS: Record<string, ToolDef> = Object.fromEntries(
  [
    addReminder, addLongTermReminder, importLiftoff, addEvent, portfolioAddProject, portfolioSetMonth, portfolioAddCard, portfolioSetHidden,
    logWeight, updateWeight, logRun, logSavedMeal, logFood, logFoodEstimate, logLeetcode, addNote,
    saveMeal, updateMeal, saveFood, applyFoodUpdate, addApplication, planApplication, updateApplication, applyApplicationUpdate, logCallback,
    addSubscription, cancelSubscription, logSpending, logSavedSpend, saveEod, addExperience, completeExperience,
  ].map((t) => [t.name, t]),
);

/**
 * The model's tool list, in a fixed order so the request prefix stays identical.
 * Strict tools together may declare at most 16 nullable/union fields (an API limit);
 * check this when adding a strict tool.
 */
export const MODEL_TOOLS: Anthropic.Tool[] = [...WRITE_TOOLS.map((n) => TOOLS[n].definition!), NO_MATCH];
