// The phone and laptop split: which screens each device gets, which checklist items each
// device shows and when they count as done, when the home card appears, and the QR code.
import { describe, expect, it } from "vitest";
import qrcode from "qrcode-generator";
import type { ChecklistFacts } from "@/lib/onboarding/ChecklistFacts";
import { checklistCardShown } from "@/lib/onboarding/checklistCardShown";
import { checklistDone } from "@/lib/onboarding/checklistDone";
import { checklistItems } from "@/lib/onboarding/checklistItems";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { freshTicks } from "@/lib/onboarding/freshTicks";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { laptopLink } from "@/lib/onboarding/laptopLink";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { phoneLink } from "@/lib/onboarding/phoneLink";
import { qrSvgPath } from "@/lib/qrSvgPath";

// "Get in shape", so the targets screen is in the order.
const SHAPE = ["shape" as const];

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("deviceKind", () => {
  it("reads a laptop as a computer, and phones and tablets as phones", () => {
    expect(deviceKind({ userAgent: UA.mac, platform: "MacIntel", maxTouchPoints: 0 })).toBe("computer");
    expect(deviceKind({ userAgent: UA.iphone, platform: "iPhone", maxTouchPoints: 5 })).toBe("phone");
    expect(deviceKind({ userAgent: UA.android, platform: "Linux armv8l", maxTouchPoints: 5 })).toBe("phone");
    expect(deviceKind({ userAgent: UA.ipad, platform: "MacIntel", maxTouchPoints: 5 })).toBe("phone");
  });
});

describe("onboardingScreens", () => {
  it("starts with What brings you here? + Text size and ends on You're all set! + laptop extras on a phone", () => {
    expect(onboardingScreens("phone", SHAPE)).toEqual(["intent", "text_size", "tabs", "dashboard", "targets", "notifications", "laptop"]);
  });
  it("starts a computer with What brings you here? + Text size too, with no notifications, ending on You're all set! + computer setup", () => {
    expect(onboardingScreens("computer", SHAPE)).toEqual(["intent", "text_size", "tabs", "dashboard", "targets", "phone"]);
  });
});

describe("flowScreen", () => {
  const LOGGED = "2026-12-13T10:00:00Z";
  it("shows the finish step as the laptop card on a phone and the computer setup / QR screen on a computer", () => {
    expect(flowScreen("finish", "phone", false, LOGGED)).toBe("laptop");
    expect(flowScreen("finish", "computer", false, LOGGED)).toBe("phone");
  });
  it("shows notifications on a phone, logged or not", () => {
    expect(flowScreen("notifications", "phone", false, null)).toBe("notifications");
    expect(flowScreen("notifications", "phone", false, LOGGED)).toBe("notifications");
  });
  it("sends an old-order row at notifications on a computer to the computer setup screen", () => {
    expect(flowScreen("notifications", "computer", false, null)).toBe("phone");
    expect(flowScreen("notifications", "computer", false, LOGGED)).toBe("phone");
  });
  it("keeps text_size inside intent, dashboard and targets inside tabs, and has no screen for first_log or done", () => {
    expect(flowScreen("intent", "phone", false, null, true)).toBe("text_size");
    expect(flowScreen("tabs", "phone", true, null)).toBe("targets");
    expect(flowScreen("tabs", "phone", false, null, false, true)).toBe("dashboard");
    // A stored step from before the dashboard screen existed still lands on the tab picker.
    expect(flowScreen("season", "phone", false, null, false, true)).toBe("dashboard");
    expect(flowScreen("season", "phone", false, null)).toBe("tabs");
    expect(flowScreen("tabs", "computer", false, null)).toBe("tabs");
    expect(flowScreen("first_log", "phone", false, null)).toBeUndefined();
    expect(flowScreen("done", "phone", false, null)).toBeUndefined();
  });
});

describe("nextScreen", () => {
  it("goes targets → notifications → laptop → done on a phone", () => {
    expect(nextScreen("targets", "phone", SHAPE, null)).toBe("notifications");
    expect(nextScreen("notifications", "phone", SHAPE, null)).toBe("laptop");
    expect(nextScreen("laptop", "phone", SHAPE, null)).toBe("done");
  });
  it("goes targets → phone → done on a computer", () => {
    expect(nextScreen("targets", "computer", SHAPE, null)).toBe("phone");
    expect(nextScreen("phone", "computer", SHAPE, null)).toBe("done");
  });
});

describe("checklistItems", () => {
  it("lists the Home Screen and notifications on a phone", () => {
    expect(checklistItems("phone", true)).toEqual(["home_screen", "notifications"]);
  });
  it("lists the connector and the extension on a computer, the extension only with Applications on", () => {
    expect(checklistItems("computer", true)).toEqual(["connector", "extension"]);
    expect(checklistItems("computer", false)).toEqual(["connector"]);
  });
});

describe("checklistDone", () => {
  const none: ChecklistFacts = { saved: [], standalone: null, pushOn: null, extensionToken: false, connectorUsed: false };

  it("counts nothing done with nothing known", () => {
    for (const i of ["home_screen", "notifications", "connector", "extension"] as const) expect(checklistDone(i, none), i).toBe(false);
  });
  it("ticks the Home Screen when running installed", () => {
    expect(checklistDone("home_screen", { ...none, standalone: true })).toBe(true);
    expect(checklistDone("home_screen", { ...none, standalone: false })).toBe(false);
  });
  it("ticks notifications when this device's push is on", () => {
    expect(checklistDone("notifications", { ...none, pushOn: true })).toBe(true);
    expect(checklistDone("notifications", { ...none, pushOn: false })).toBe(false);
  });
  it("ticks the extension when it has a token, and the connector once it has written", () => {
    expect(checklistDone("extension", { ...none, extensionToken: true })).toBe(true);
    expect(checklistDone("connector", { ...none, connectorUsed: true })).toBe(true);
  });
  it("ticks anything saved, so a computer shows the phone's Home Screen and notifications", () => {
    const saved: ChecklistFacts = { ...none, saved: ["home_screen", "notifications", "connector"] };
    expect(checklistDone("home_screen", saved)).toBe(true);
    expect(checklistDone("notifications", saved)).toBe(true);
    expect(checklistDone("connector", saved)).toBe(true);
    expect(checklistDone("extension", saved)).toBe(false);
  });
  it("doesn't let one item's fact tick another", () => {
    expect(checklistDone("connector", { ...none, extensionToken: true, standalone: true, pushOn: true })).toBe(false);
    expect(checklistDone("extension", { ...none, connectorUsed: true })).toBe(false);
  });
});

describe("freshTicks", () => {
  it("saves what only the phone can see, once", () => {
    expect(freshTicks({ standalone: true, pushOn: true }, [])).toEqual(["home_screen", "notifications"]);
    expect(freshTicks({ standalone: true, pushOn: true }, ["home_screen"])).toEqual(["notifications"]);
    expect(freshTicks({ standalone: true, pushOn: true }, ["home_screen", "notifications"])).toEqual([]);
  });
  it("saves live extension tokens and connector writes on a computer, once", () => {
    expect(freshTicks({ standalone: null, pushOn: null, extensionToken: true, connectorUsed: true }, [])).toEqual(["extension", "connector"]);
    expect(freshTicks({ standalone: null, pushOn: null, extensionToken: true, connectorUsed: true }, ["extension"])).toEqual(["connector"]);
    expect(freshTicks({ standalone: null, pushOn: null, extensionToken: true, connectorUsed: true }, ["extension", "connector"])).toEqual([]);
  });
  it("saves nothing a computer reports (null) or that isn't done", () => {
    expect(freshTicks({ standalone: null, pushOn: null }, [])).toEqual([]);
    expect(freshTicks({ standalone: false, pushOn: false, extensionToken: false, connectorUsed: false }, [])).toEqual([]);
  });
});

describe("checklistCardShown", () => {
  const done = { step: "done" as const, startedOn: "phone" as const, checklistDismissed: false };
  it("shows on the other kind of device once setup is done", () => {
    expect(checklistCardShown(done, "computer")).toBe(true);
    expect(checklistCardShown({ ...done, startedOn: "computer" }, "phone")).toBe(true);
  });
  it("doesn't show on the device that ran setup", () => {
    expect(checklistCardShown(done, "phone")).toBe(false);
  });
  it("doesn't show mid-setup, once dismissed, or for anyone with no starting device (the owner)", () => {
    expect(checklistCardShown({ ...done, step: "first_log" }, "computer")).toBe(false);
    expect(checklistCardShown({ ...done, checklistDismissed: true }, "computer")).toBe(false);
    expect(checklistCardShown({ ...done, startedOn: null }, "computer")).toBe(false);
  });
});

describe("links", () => {
  it("sends the laptop to the setup checklist through sign-in, and the phone to the install page", () => {
    expect(laptopLink("https://t.example")).toBe("https://t.example/login?next=%2Fsettings%2Fsetup");
    expect(phoneLink("https://t.example")).toBe("https://t.example/login?invite");
  });
});

describe("qrSvgPath", () => {
  it("draws exactly the library's dark modules", () => {
    const text = phoneLink("https://talos.example");
    const { size, d } = qrSvgPath(text);
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    expect(size).toBe(qr.getModuleCount());
    let dark = 0;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (qr.isDark(r, c)) dark++;
    expect(d.match(/M/g)?.length).toBe(dark);
    // The finder pattern's top-left corner is always dark.
    expect(d.startsWith("M0 0h1v1h-1z")).toBe(true);
  });
});
