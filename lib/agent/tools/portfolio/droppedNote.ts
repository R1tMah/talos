export const droppedNote = (d: string[]) => (d.length ? ` Left out (not in your words): ${d.map((x) => `“${x}”`).join(", ")}.` : "");
