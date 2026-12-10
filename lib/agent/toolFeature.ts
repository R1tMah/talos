import type { Feature } from "@/lib/features/Feature";

/** Chat tools that reach outside Talos through a switched feature: the model is offered them, and they commit, only while it's on. */
export const TOOL_FEATURE: Readonly<Record<string, Feature>> = {
  add_event: "google",
  portfolio_add_project: "portfolio",
  portfolio_set_timeline_month: "portfolio",
  portfolio_add_card: "portfolio",
  portfolio_set_hidden: "portfolio",
};
