/**
 * Which install steps to show:
 * - installed: already running from the Home Screen (or as an installed app), so skip to signup;
 * - ios-safari: Share, then Add to Home Screen;
 * - ios-other: another iPhone browser, so "open this in Safari";
 * - android: the install prompt, or menu, then Install;
 * - desktop: installing is optional.
 */
export type Device = "installed" | "ios-safari" | "ios-other" | "android" | "desktop";

export interface DeviceInfo {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** `display-mode: standalone` matched, or iOS's navigator.standalone. */
  standalone: boolean;
}

// iPhone browsers other than Safari all say "Safari" in their user agent too, so they're told
// apart by their own tokens: Chrome, Firefox, Edge, Opera, Google app, DuckDuckGo, and the
// in-app browsers of Facebook, Instagram, LinkedIn, Snapchat, TikTok and Line.
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|FBAN|FBAV|Instagram|LinkedInApp|Snapchat|musical_ly|BytedanceWebview|Line\//;

export function detectDevice(d: DeviceInfo): Device {
  if (d.standalone) return "installed";
  // iPadOS, and an iPhone with Safari's Request Desktop Website on, send a Mac user agent (and
  // the platform may say MacIntel or iPhone); no Mac has a touchscreen, so touch gives them away.
  const ios = /iPad|iPhone|iPod/.test(d.userAgent) || /iPad|iPhone|iPod/.test(d.platform) || (/Macintosh/.test(d.userAgent) && d.maxTouchPoints > 1);
  if (ios) return /Safari\//.test(d.userAgent) && !NOT_SAFARI.test(d.userAgent) ? "ios-safari" : "ios-other";
  if (/Android/.test(d.userAgent)) return "android";
  return "desktop";
}
