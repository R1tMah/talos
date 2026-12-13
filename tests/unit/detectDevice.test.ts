// Settings > Extension tells phones and tablets to connect from a computer whenever this says
// anything but "desktop", so a laptop must read as desktop and every phone or tablet must not.
import { describe, expect, it } from "vitest";
import { detectDevice } from "@/lib/onboarding/detectDevice";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  // iPadOS asks for the desktop site: a Mac user agent, told apart only by touch.
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  macChrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  windowsChrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

const device = (userAgent: string, platform: string, maxTouchPoints = 0, standalone = false) =>
  detectDevice({ userAgent, platform, maxTouchPoints, standalone });

describe("detectDevice", () => {
  it("reads laptops as desktop", () => {
    expect(device(UA.macChrome, "MacIntel")).toBe("desktop");
    expect(device(UA.windowsChrome, "Win32")).toBe("desktop");
  });

  it("reads phones and tablets as something else", () => {
    expect(device(UA.iphoneSafari, "iPhone", 5)).toBe("ios-safari");
    expect(device(UA.iphoneChrome, "iPhone", 5)).toBe("ios-other");
    expect(device(UA.android, "Linux armv8l", 5)).toBe("android");
    expect(device(UA.ipad, "MacIntel", 5)).toBe("ios-safari");
  });

  it("reads an iPhone asking for the desktop site as an iPhone, whatever its platform says", () => {
    expect(device(UA.ipad, "iPhone", 5)).toBe("ios-safari");
    expect(device(UA.ipad, "MacIntel", 5)).toBe("ios-safari");
    expect(device(UA.ipad, "", 5)).toBe("ios-safari");
    expect(device(UA.ipad, "MacIntel", 0)).toBe("desktop");
  });

  it("says installed for a Home Screen app, so callers asking about the hardware pass standalone false", () => {
    expect(device(UA.iphoneSafari, "iPhone", 5, true)).toBe("installed");
    expect(device(UA.iphoneSafari, "iPhone", 5, false)).not.toBe("desktop");
  });
});
