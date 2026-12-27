/** Resolves when a re-save was saved, or found nothing (removed since it was read); throws otherwise. */
export async function rewritten(res: PromiseLike<{ data: unknown; error: unknown }>): Promise<void> {
  const { data, error } = await res;
  const status = (data as { status?: string } | null)?.status;
  if (error || (status !== "saved" && status !== "not_found")) throw new Error("private journals: a re-save failed");
}
