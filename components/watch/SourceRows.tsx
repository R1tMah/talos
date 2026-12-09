import Link from "next/link";
import { IconChevron, IconX } from "@/components/Icons";
import type { WatchSource } from "@/lib/watch/data";

/** A row per Watch source: its name opens it, × asks to delete it (as the weather Locations rows do). */
export function SourceRows({ sources, busy, onDelete }: {
  sources: Pick<WatchSource, "id" | "title" | "enabled">[];
  busy: boolean;
  onDelete: (id: string) => void;
}) {
  return sources.map((s) => (
    <div key={s.id} className="row watch-src">
      <Link href={`/watch/${s.id}`} className="watch-src-open">
        <span className="row-label">{s.title}</span>
        <IconChevron />
      </Link>
      <button type="button" className="icon-btn wx-x" aria-label={`Delete ${s.title}`} disabled={busy} onClick={() => onDelete(s.id)}>
        <IconX size={16} />
      </button>
    </div>
  ));
}
