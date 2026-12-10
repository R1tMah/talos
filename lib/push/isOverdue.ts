/**
 * Past due: due before today (the app's 4 AM day). A reminder due today isn't overdue
 * until its day is over; EOD already lists those.
 */
export const isOverdue = (due: string | null, today: string) => due != null && due < today;
