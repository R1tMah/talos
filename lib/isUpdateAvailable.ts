/** Whether the deployed server commit differs from the bundle's commit SHA. */
export function isUpdateAvailable(currentSha: string, latestSha: unknown): boolean {
  if (!currentSha || typeof latestSha !== "string") return false;
  const trimmed = latestSha.trim();
  return trimmed.length > 0 && trimmed !== currentSha;
}
