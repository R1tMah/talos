import type Anthropic from "@anthropic-ai/sdk";
import type { Check } from "./Check";
import type { Commit } from "./Commit";
import type { Ctx } from "./Ctx";
import type { Db } from "./Db";
import type { Resolved } from "./Resolved";
import type { ToolInput } from "./ToolInput";

export interface ToolDef {
  name: string;
  display: string; // shown on option chips
  /** Omitted for internal tools that only exist as proposals (e.g. update_weight). */
  definition?: Anthropic.Tool;
  check?(input: ToolInput, ctx: Ctx): Promise<Check>;
  commit(r: Resolved, db: Db): Promise<Commit>;
  /** Merges values from a missing-fields card. Returns a message when they're not usable. */
  fill?(r: Resolved, values: ToolInput): Resolved | string;
  /**
   * For tools that always ask before saving (not because anything looks wrong): the card's
   * question and button, in place of the warning wording. Its `warnings` are then the summary.
   */
  confirm?: { title: string; action: string };
}
