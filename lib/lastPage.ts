// The page someone was on before opening Settings, so "Send feedback" can say which screen
// it's about. Kept per tab in sessionStorage: it's only a hint, and private to this visit.
const KEY = "talos.lastPage";

export function rememberPage(path: string) {
  if (path.startsWith("/settings")) return;
  try {
    sessionStorage.setItem(KEY, path);
  } catch {}
}

export function lastPage(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
