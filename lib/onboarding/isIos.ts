/**
 * An iPhone, iPad or iPod, in any browser. iPadOS, and an iPhone with Safari's Request Desktop
 * Website on, send a Mac user agent (and the platform may say MacIntel or iPhone); no Mac has a
 * touchscreen, so touch gives them away.
 */
export function isIos(d: { userAgent: string; platform: string; maxTouchPoints: number }): boolean {
  return /iPad|iPhone|iPod/.test(d.userAgent) || /iPad|iPhone|iPod/.test(d.platform) || (/Macintosh/.test(d.userAgent) && d.maxTouchPoints > 1);
}
