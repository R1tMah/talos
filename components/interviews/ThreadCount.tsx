import type { ThreadSummary } from "@/lib/callbacksData";
import { IconChat } from "@/components/Icons";

/** How many updates a callback's thread has, beside its line in the list. */
export function ThreadCount({ summary }: { summary: ThreadSummary | undefined }) {
  if (!summary) return null;
  return (
    <span className="cb-count" aria-label={`${summary.count} updates`}>
      <IconChat size={12} />
      {summary.count}
    </span>
  );
}
