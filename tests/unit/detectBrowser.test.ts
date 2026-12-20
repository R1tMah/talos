// The install guide shows one browser's steps, so each user agent must land on its own browser.
import { describe, expect, it } from "vitest";
import { detectBrowser } from "@/lib/onboarding/detectBrowser";
import { safariVersion } from "@/lib/onboarding/safariVersion";

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
const PIXEL = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko)";
const UA = {
  iphoneSafari27: `${IOS} Version/27.0 Mobile/15E148 Safari/604.1`,
  iphoneSafari26: `${IOS} Version/26.1 Mobile/15E148 Safari/604.1`,
  iphoneSafari18: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  ipadSafari: `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15`,
  ipadOldStyle: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphoneChrome: `${IOS} CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`,
  iphoneFirefox: `${IOS} FxiOS/146.0 Mobile/15E148 Safari/605.1.15`,
  iphoneEdge: `${IOS} Version/18.0 EdgiOS/143.0.3650.70 Mobile/15E148 Safari/605.1.15`,
  iphoneInstagram: `${IOS} Mobile/15E148 Instagram 360.0.0.30.109 (iPhone16,2; iOS 18_7; en_US; en; scale=3.00; 1290x2796; 123)`,
  iphoneFacebook: `${IOS} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0.0.40.100;FBBV/1;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/18.7]`,
  iphoneGmail: `${IOS} Mobile/15E148`,
  iphoneGoogleApp: `${IOS} GSA/380.0.794 Mobile/15E148 Safari/604.1`,
  androidChrome: `${PIXEL} Chrome/143.0.0.0 Mobile Safari/537.36`,
  samsung: "Mozilla/5.0 (Linux; Android 15; SAMSUNG SM-S931B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0",
  androidEdge: `${PIXEL} Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.3650.66`,
  androidInstagram: "Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.7499.52 Mobile Safari/537.36 Instagram 360.0.0.30.109 Android",
  androidGmail: "Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.7499.52 Mobile Safari/537.36",
  macChrome: `${MAC} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36`,
  macSafari: `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15`,
  windowsEdge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.3650.66",
  windowsFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
};

const browser = (userAgent: string, platform: string, maxTouchPoints: number) => detectBrowser({ userAgent, platform, maxTouchPoints });
const iphone = (ua: string) => browser(ua, "iPhone", 5);
const android = (ua: string) => browser(ua, "Linux armv8l", 5);

describe("detectBrowser", () => {
  it("tells iPhone Safari from iPad Safari, including an iPad sending a Mac user agent", () => {
    expect(iphone(UA.iphoneSafari27)).toBe("iphone-safari");
    expect(browser(UA.ipadSafari, "MacIntel", 5)).toBe("ipad-safari");
    expect(browser(UA.ipadOldStyle, "iPad", 5)).toBe("ipad-safari");
  });

  it("keeps an iPhone asking for the desktop site on the iPhone steps", () => {
    expect(browser(UA.ipadSafari, "iPhone", 5)).toBe("iphone-safari");
  });

  it("sends other iOS browsers to Safari, and tells in-app browsers apart", () => {
    expect(iphone(UA.iphoneChrome)).toBe("ios-browser");
    expect(iphone(UA.iphoneFirefox)).toBe("ios-browser");
    expect(iphone(UA.iphoneEdge)).toBe("ios-browser");
    expect(iphone(UA.iphoneInstagram)).toBe("ios-in-app");
    expect(iphone(UA.iphoneFacebook)).toBe("ios-in-app");
    expect(iphone(UA.iphoneGmail)).toBe("ios-in-app");
    expect(iphone(UA.iphoneGoogleApp)).toBe("ios-in-app");
  });

  it("finds each Android browser, and web views as in-app", () => {
    expect(android(UA.androidChrome)).toBe("android-chrome");
    expect(android(UA.samsung)).toBe("android-samsung");
    expect(android(UA.androidFirefox)).toBe("android-firefox");
    expect(android(UA.androidEdge)).toBe("android-other");
    expect(android(UA.androidInstagram)).toBe("android-in-app");
    expect(android(UA.androidGmail)).toBe("android-in-app");
  });

  it("finds each desktop browser, and a Mac without touch is never an iPad", () => {
    expect(browser(UA.macChrome, "MacIntel", 0)).toBe("desktop-chrome");
    expect(browser(UA.macSafari, "MacIntel", 0)).toBe("desktop-safari");
    expect(browser(UA.windowsEdge, "Win32", 0)).toBe("desktop-edge");
    expect(browser(UA.windowsFirefox, "Win32", 0)).toBe("desktop-other");
  });
});

describe("safariVersion", () => {
  it("reads Version/, not the OS token, which iOS 26 froze at 18", () => {
    expect(safariVersion(UA.iphoneSafari27)).toBe(27);
    expect(safariVersion(UA.iphoneSafari26)).toBe(26);
    expect(safariVersion(UA.iphoneSafari18)).toBe(18);
    expect(safariVersion(UA.iphoneGmail)).toBeNull();
  });
});
