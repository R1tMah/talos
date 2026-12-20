import type { Browser } from "./detectBrowser";

/** Drawn to look like the control the step names (InstallStepIcon). */
export type StepIcon = "lines" | "dots" | "kebab" | "menu" | "share" | "more" | "add" | "install" | "dock" | "copy" | "open" | "app";

/** `text` marks the words on screen as **bold**. `copy` puts a Copy link button on the step. */
export interface InstallStep {
  icon: StepIcon;
  text: string;
  copy?: true;
}

const openOnPhone: InstallStep = { icon: "app", text: "Open **Talos** from your Home Screen and sign up there." };

/**
 * This browser's steps to install Talos, checked against each browser in December 2026 (see
 * .builder/progress.md on the 7a-install branch for sources). `safari` is Safari's major
 * version, for iPhone: Safari 26 hid Share behind ••• and added View More, Safari 27 moved the
 * menu to ☰. Empty when the browser can't install.
 */
export function installSteps(browser: Browser, safari: number | null): InstallStep[] {
  switch (browser) {
    case "iphone-safari": {
      if (safari !== null && safari < 26)
        return [
          { icon: "share", text: "Tap **Share** in the toolbar." },
          { icon: "add", text: "Scroll down, tap **Add to Home Screen**, then **Add**." },
          openOnPhone,
        ];
      return [
        safari === 26
          ? { icon: "dots", text: "Tap **•••** next to the address, then **Share**. (If you see **Share** in the toolbar, tap that.)" }
          : { icon: "lines", text: "Tap **☰** to the left of the address, then **Share**." },
        { icon: "more", text: "Tap **View More**." },
        { icon: "add", text: "Tap **Add to Home Screen**, leave **Open as Web App** on, then tap **Add**." },
        openOnPhone,
      ];
    }
    case "ipad-safari":
      return [
        { icon: "share", text: "Tap **Share** at the top of Safari. If it isn't there, open the menu beside the address, then **Share**." },
        { icon: "add", text: "Tap **Add to Home Screen** (under **View More** if you don't see it), then **Add**." },
        openOnPhone,
      ];
    case "ios-browser":
      return [
        { icon: "copy", text: "Copy this page's link.", copy: true },
        { icon: "open", text: "Open **Safari** and paste it into the address bar." },
        { icon: "share", text: "Safari then shows you how to add Talos to your Home Screen." },
      ];
    case "ios-in-app":
      return [
        { icon: "dots", text: "Tap **•••** or the share button in this app." },
        { icon: "open", text: "Choose **Open in Safari** (or **Open in browser**)." },
        { icon: "copy", text: "No such option? Copy the link and paste it into Safari.", copy: true },
      ];
    case "android-chrome":
      return [
        { icon: "kebab", text: "Tap **⋮** at the top right." },
        { icon: "install", text: "Tap **Install app** (or **Install and create shortcut**), then **Install**." },
        { ...openOnPhone, text: "Open **Talos** from your home screen and sign up there." },
      ];
    case "android-samsung":
      return [
        { icon: "menu", text: "Tap **☰** at the bottom right." },
        { icon: "add", text: "Tap **Add page to**, then **Home screen**." },
        { ...openOnPhone, text: "Open **Talos** from your home screen and sign up there." },
      ];
    case "android-firefox":
      return [
        { icon: "kebab", text: "Tap **⋮** in Firefox's toolbar." },
        { icon: "add", text: "Tap **Add to Home screen** (it may say **Add app to Home screen**), then **Add**." },
        { ...openOnPhone, text: "Open **Talos** from your home screen and sign up there." },
      ];
    case "android-other":
      return [
        { icon: "kebab", text: "Open your browser's menu." },
        { icon: "install", text: "Tap **Install app** or **Add to Home screen**. No such option? Open this page in **Chrome**." },
        { ...openOnPhone, text: "Open **Talos** from your home screen and sign up there." },
      ];
    case "android-in-app":
      return [
        { icon: "kebab", text: "Tap **⋮** at the top right of this app." },
        { icon: "open", text: "Choose **Open in Chrome** (or **Open in browser**)." },
        { icon: "copy", text: "No such option? Copy the link and paste it into Chrome.", copy: true },
      ];
    case "desktop-chrome":
      return [
        { icon: "install", text: "Click the **install** icon at the right of the address bar." },
        { icon: "kebab", text: "Not there? Click **⋮**, then **Cast, save, and share**, then **Install page as app**." },
      ];
    case "desktop-edge":
      return [{ icon: "install", text: "Click **App available** at the right of the address bar, then **Install**." }];
    case "desktop-safari":
      return [
        { icon: "dock", text: "Choose **File** > **Add to Dock** (or **Share** > **Add to Dock**), then **Add**." },
        { icon: "app", text: "Open **Talos** from the Dock and sign up there." },
      ];
    case "desktop-other":
      return [];
  }
}
