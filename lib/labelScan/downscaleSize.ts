/**
 * The size to draw a photo at before upload: the longest side at most `max`, the shape kept,
 * never enlarged. About 1200 px is enough to read a label and keeps a JPEG near 200 KB.
 */
export function downscaleSize(width: number, height: number, max = 1200): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  const k = max / long;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
