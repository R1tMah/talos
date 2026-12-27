import type { Field } from "@/components/FormSheet";

/**
 * The note sheet's fields. A new note picks its date; an existing one can't move, because
 * `set_note_body` takes only the text. The body is kept exactly as typed, line breaks and
 * surrounding spaces included, and gets room for several lines.
 */
export const weightNoteFields = (isNew: boolean): Field[] => [
  ...(isNew ? [{ name: "date", label: "Date", type: "date" as const }] : []),
  { name: "body", label: "Note", type: "textarea", trim: false, rows: 8, placeholder: "In your own words" },
];
