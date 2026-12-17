// Cards that start in Once in a while. Everything else, and every custom group, starts on the Dashboard.
const OCCASIONAL = new Set(["learning", "reminders", "letters", "portfolio"]);

export const cardHome = (id: string): "main" | "once" => (OCCASIONAL.has(id) ? "once" : "main");
