"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { settingsTextSize, type TextSizeChoice } from "@/lib/settingsTextSize";
import { settingsTheme, type ThemeChoice } from "@/lib/settingsTheme";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { memoryOnboardingStore } from "@/lib/onboarding/memoryOnboardingStore";
import { OnboardingActionsContext } from "@/lib/onboarding/OnboardingActionsContext";
import { onboardingScreens, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { previewOnboardingActions } from "@/lib/onboarding/previewOnboardingActions";
import { previewStartState } from "@/lib/onboarding/previewStartState";
import { realOnboardingActions } from "@/lib/onboarding/realOnboardingActions";
import type { DeviceKind } from "@/lib/onboarding/types";
import { useIsOwner } from "@/lib/useIsOwner";
import { OnboardingFlow } from "./OnboardingFlow";

const LABELS: Record<OnboardingScreen, string> = {
  intent: "Intent",
  season_intro: "Let's make a season",
  season: "Define your season",
  tabs: "Trackers and dashboard",
  targets: "Targets",
  notifications: "Notifications",
  laptop: "Last screen",
  phone: "Last screen",
};

/**
 * The owner's preview of onboarding: the real screens on a made-up user, in memory, with a bar
 * to pick the device and the screen to start at. Nothing is saved (previewOnboardingActions),
 * and the owner's own onboarding state is never read. Anyone else is sent home.
 */
export function OnboardingPreview() {
  const router = useRouter();
  const owner = useIsOwner();
  const [kind, setKind] = useState<DeviceKind>("phone");
  const [start, setStart] = useState<OnboardingScreen>("intent");
  const [textSize, setTextSize] = useState<TextSizeChoice>("normal");
  const [theme, setTheme] = useState<ThemeChoice>("dark");
  const [run, setRun] = useState(0);

  useEffect(() => {
    setKind(deviceKind(navigator));
    setTextSize(settingsTextSize.read());
    setTheme(settingsTheme.read());
    return () => {
      settingsTextSize.setDom(settingsTextSize.read());
      settingsTheme.setDom(settingsTheme.read());
    };
  }, []);
  useEffect(() => {
    if (owner === false) router.replace("/");
  }, [owner, router]);

  const actions = useMemo(() => {
    const store = memoryOnboardingStore(previewStartState(start, kind));
    return previewOnboardingActions(store, () => realOnboardingActions.readPushDevice());
    // `run` makes Restart a fresh store.
  }, [start, kind, run]);

  if (!owner) return <PageSkeleton />;

  const screens = onboardingScreens(kind, ["nutrition"]);
  const pickKind = (k: DeviceKind) => {
    setKind(k);
    // The last screen differs by device.
    if (!onboardingScreens(k, ["nutrition"]).includes(start)) setStart(start === "laptop" ? "phone" : start === "phone" ? "laptop" : "intent");
  };

  return (
    <>
      <div className="card ob-preview-bar" role="region" aria-label="Onboarding preview">
        <strong>Preview — nothing is saved</strong>
        <div className="ob-actions">
          {(["phone", "computer"] as const).map((k) => (
            <button key={k} type="button" className={`btn${kind === k ? " btn-primary" : ""}`} aria-pressed={kind === k} onClick={() => pickKind(k)}>
              {k === "phone" ? "Phone" : "Computer"}
            </button>
          ))}
        </div>
        <label className="row" style={{ padding: 0 }}>
          <span className="row-label">Start at</span>
          <select className="row-select" value={start} onChange={(e) => setStart(e.target.value as OnboardingScreen)}>
            {screens.map((s) => (
              <option key={s} value={s}>
                {LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-block" onClick={() => setRun((n) => n + 1)}>
          Restart
        </button>
      </div>
      <OnboardingActionsContext.Provider value={actions}>
        <OnboardingFlow
          key={`${kind}-${start}-${run}`}
          initialKind={kind}
          initialScreen={start}
          previewTextSize={textSize}
          onPreviewTextSize={setTextSize}
          previewTheme={theme}
          onPreviewTheme={setTheme}
          onExit={() => router.replace("/settings")}
        />
      </OnboardingActionsContext.Provider>
    </>
  );
}
