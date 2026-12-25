// No "use client": pure, so it's unit tested.

/**
 * The Import applications sheet's example file, for any profession. `applied` is the person's
 * name for their Applied status, so the example imports cleanly however they've renamed it.
 * The third row's link has no https:// and its status is blank, to show both are fine.
 */
export function importExampleCsv(applied: string): string {
  const status = /[",\n]/.test(applied) ? `"${applied.replace(/"/g, '""')}"` : applied;
  return [
    "Company,Position,Date applied,Status,Link",
    `City Hospital,Registered Nurse,2026-11-02,${status},https://careers.cityhospital.example.org/jobs/42`,
    `Lakeside School District,Grade 4 Teacher,11/5/2026,${status},`,
    "Northwind Software,Data Analyst,2026-11-09,,jobs.northwind.example.com/analyst",
  ].join("\n") + "\n";
}
