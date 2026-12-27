import { setUpAccount } from "./setUpAccount.mjs";

/** 10F: someone who picked Health & fitness and has never weighed in. No weigh-ins, phases, breaks or notes. */
export const weightEmptyPersona = {
  name: "weight-empty",
  timezone: "America/Chicago",
  test: "Weight from nothing: the empty state, the first weigh-in, the first note, phase and break, each with Undo",
  async seed(w) {
    await setUpAccount(w, { timezone: "America/Chicago", intents: ["shape"] });
  },
};
