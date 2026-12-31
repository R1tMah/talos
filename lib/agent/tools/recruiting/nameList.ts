export const nameList = (ms: { company: string; position: string }[]) => ms.map((m) => `${m.company} · ${m.position}`).join("; ");
