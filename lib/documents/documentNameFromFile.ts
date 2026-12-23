// No "use client": pure, so it's unit tested.

/** The name a new document starts with: its file's name without the extension, at most 200 characters. */
export function documentNameFromFile(fileName: string): string {
  const base = fileName.trim().replace(/\.[^./\\]{1,8}$/, "").trim();
  return (base || fileName.trim()).slice(0, 200);
}
