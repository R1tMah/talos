"use client";

import Link from "next/link";
import { debriefHref } from "@/lib/interviews/debriefHref";

/**
 * "Add debrief" inside a list row that itself opens the event: straight into that event's
 * debrief instead, without the row's click also firing.
 */
export function AddDebriefLink({ callbackId }: { callbackId: string }) {
  return (
    <Link
      className="add-debrief"
      href={debriefHref(callbackId)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      Add debrief
    </Link>
  );
}
