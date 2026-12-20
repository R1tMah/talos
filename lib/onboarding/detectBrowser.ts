import { detectDevice, type DeviceInfo } from "./detectDevice";

/**
 * Which browser's install steps to show. Finer than detectDevice only where the steps differ:
 * - iphone-safari / ipad-safari: Share, then Add to Home Screen (the way to Share differs);
 * - ios-browser: Chrome, Firefox, Edge and the like on iOS, sent to Safari;
 * - ios-in-app / android-in-app: an app's built-in browser (Instagram, Gmail, Facebook…), which
 *   can't install anything, sent to the real browser;
 * - android-chrome / android-samsung / android-firefox / android-other: each has its own menu;
 * - desktop-chrome / desktop-edge / desktop-safari: each installs its own way;
 * - desktop-other: Firefox and the rest, which can't install a web app.
 */
export type Browser =
  | "iphone-safari"
  | "ipad-safari"
  | "ios-browser"
  | "ios-in-app"
  | "android-chrome"
  | "android-samsung"
  | "android-firefox"
  | "android-in-app"
  | "android-other"
  | "desktop-chrome"
  | "desktop-edge"
  | "desktop-safari"
  | "desktop-other";

// Real browsers on iOS name themselves; an app's web view either says nothing after Mobile/…
// (Gmail, Outlook) or names the app.
const IOS_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|Brave/;
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|musical_ly|BytedanceWebview|Line\/|GSA\/|Pinterest|Twitter|; wv\)/;

export function detectBrowser(d: Omit<DeviceInfo, "standalone">): Browser {
  const ua = d.userAgent;
  const device = detectDevice({ ...d, standalone: false });
  if (device === "ios-safari") {
    // An iPhone asking for the desktop site sends a Mac user agent too, but its platform still says iPhone.
    const ipad = /iPad/.test(ua) || /iPad/.test(d.platform) || (/Macintosh/.test(ua) && !/iPhone/.test(d.platform));
    return ipad ? "ipad-safari" : "iphone-safari";
  }
  if (device === "ios-other") return IOS_BROWSER.test(ua) && !IN_APP.test(ua) ? "ios-browser" : "ios-in-app";
  if (device === "android") {
    if (IN_APP.test(ua)) return "android-in-app";
    if (/SamsungBrowser/.test(ua)) return "android-samsung";
    if (/Firefox\//.test(ua)) return "android-firefox";
    if (/Chrome\//.test(ua) && !/EdgA|OPR\/|YaBrowser|UCBrowser|MiuiBrowser|HuaweiBrowser|HeyTapBrowser|VivoBrowser/.test(ua)) return "android-chrome";
    return "android-other";
  }
  if (/Edg\//.test(ua)) return "desktop-edge";
  if (/Chrome\//.test(ua) && !/OPR\//.test(ua)) return "desktop-chrome";
  if (/Version\/[\d.]+.*Safari\//.test(ua) && !/Chrome|Chromium|Firefox/.test(ua)) return "desktop-safari";
  return "desktop-other";
}
