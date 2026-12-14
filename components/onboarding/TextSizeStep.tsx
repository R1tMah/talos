"use client";

import { useEffect, useState } from "react";
import { Segmented } from "@/components/ui";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { settingsTextSize, type TextSizeChoice } from "@/lib/settingsTextSize";

/**
 * Per-device text size step right after "What brings you here?": updates `data-text-size` live
 * (without writing localStorage in preview mode) and lets users preview readability before tabs.
 */
export function TextSizeStep({
  previewTextSize,
  onPreviewTextSize,
  onDone,
}: {
  previewTextSize?: TextSizeChoice;
  onPreviewTextSize?: (s: TextSizeChoice) => void;
  onDone: () => void;
}) {
  const { preview } = useOnboardingActions();
  const [size, setSize] = useState<TextSizeChoice>(() => previewTextSize ?? "normal");

  useEffect(() => {
    setSize(preview && previewTextSize ? previewTextSize : settingsTextSize.read());
  }, [preview, previewTextSize]);

  const pick = (next: TextSizeChoice) => {
    setSize(next);
    if (preview) {
      settingsTextSize.setDom(next);
      onPreviewTextSize?.(next);
    } else {
      settingsTextSize.apply(next);
    }
  };

  return (
    <section className="card ob-card">
      <h2>Text size</h2>
      <p className="ob-note">Choose how large text looks on this device. You can change this anytime in Settings.</p>
      <Segmented options={settingsTextSize.options} value={size} onChange={pick} />
      <div className="ob-setup-block">
        <span className="label">Sample</span>
        <span>Turkey sandwich · 480 cal · 28 g protein</span>
        <span className="ob-note">Confirming logs the midpoint.</span>
      </div>
      <button type="button" className="btn btn-primary btn-block" onClick={onDone}>
        Continue
      </button>
    </section>
  );
}
