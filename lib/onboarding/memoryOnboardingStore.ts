import type { OnboardingState, OnboardingStore } from "./types";

/** An OnboardingStore that lives in memory, starting from `initial`: nothing it does leaves the page. */
export function memoryOnboardingStore(initial: OnboardingState): OnboardingStore {
  let state = initial;
  const set = (changes: Partial<OnboardingState>) => {
    state = { ...state, ...changes };
  };
  return {
    getState: async () => state,
    setStep: async (step) => set({ step }),
    setPath: async (path) => set({ path }),
    setTabs: async (tabs) => set({ tabs }),
    setIntents: async (intents, other) => set({ intents, intentOther: other }),
    logEvent: async () => {},
    checkInvite: async () => "invited",
    saveNudge: async () => {},
    hasFirstEntry: async () => false,
    // The real one moves a user on the first-log step on to finish.
    recordFirstLog: async (path) => set({ path, firstLogAt: new Date().toISOString(), step: state.step === "first_log" ? "finish" : state.step }),
    setBanner: async (banner) => set({ banner }),
    setStartedOn: async (startedOn) => set({ startedOn: state.startedOn ?? startedOn }),
    tickChecklist: async (items) => set({ checklistDone: [...new Set([...state.checklistDone, ...items])] }),
    dismissChecklist: async (checklistDismissed) => set({ checklistDismissed }),
    dismissSeasonBanner: async (seasonBannerDismissed) => set({ seasonBannerDismissed }),
    saveHealth: async (changes) => set({ health: { ...state.health, ...changes } }),
  };
}
