import { AiOffError } from "./AiOffError";
import { OverCapError } from "./OverCapError";

/** A Claude call the app refused for this user, before calling: over a cap, or AI switched off. */
export const isClaudeRefused = (e: unknown): e is OverCapError | AiOffError => e instanceof OverCapError || e instanceof AiOffError;
