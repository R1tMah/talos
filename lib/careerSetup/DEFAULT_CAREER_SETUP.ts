import { CAREER_INTENT_TABS } from "@/lib/onboarding/CAREER_INTENT_TABS";
import type { CareerSetup } from "./CareerSetup";

/** Where the Career setup starts, and what Skip keeps: a profession-neutral job search, with what Career turned on before the setup existed. */
export const DEFAULT_CAREER_SETUP: CareerSetup = { track: "general", modules: [...CAREER_INTENT_TABS] };
