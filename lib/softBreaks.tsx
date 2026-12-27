import { Fragment, type ReactNode } from "react";

/**
 * A file-style name ("jane_doe_resume_v2") with a line-break opportunity after each underscore,
 * so on a narrow screen it wraps between its parts instead of mid-word.
 */
export function softBreaks(name: string): ReactNode {
  const parts = name.split(/(?<=_)/);
  if (parts.length < 2) return name;
  return parts.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {p}
    </Fragment>
  ));
}
