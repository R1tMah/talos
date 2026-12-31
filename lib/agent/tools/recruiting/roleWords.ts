export const roleWords = (s: string) => s.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w && !["the", "one", "role", "position", "job", "for", "at"].includes(w));
