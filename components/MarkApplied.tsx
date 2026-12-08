"use client";

import { useState } from "react";
import { MarkAppliedSheet } from "./MarkAppliedSheet";

/** A to-apply item's Mark applied button and its sheet. The screen follows the item to its application. */
export function MarkApplied({ item }: { item: { id: string; company: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        Mark applied
      </button>
      {open && <MarkAppliedSheet item={item} onClose={() => setOpen(false)} />}
    </>
  );
}
