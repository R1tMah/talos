"use client";

import { useEffect, useId, useRef, useState } from "react";
import { settingsTextSize, type TextSizeChoice } from "@/lib/settingsTextSize";
import { settingsTheme, type ThemeChoice } from "@/lib/settingsTheme";

/**
 * The optional "Aa" disclosure on the welcome screen and onboarding's top bar: Appearance (theme)
 * and text size, applied live and saved per device the way Settings > Appearance saves them. In
 * the owner's preview (the onPreview* callbacks) only the page changes.
 */
export function OnboardingTextSize({ previewSize, onPreviewSize, previewTheme, onPreviewTheme }: {
  previewSize?: TextSizeChoice;
  onPreviewSize?: (size: TextSizeChoice) => void;
  previewTheme?: ThemeChoice;
  onPreviewTheme?: (theme: ThemeChoice) => void;
}) {
  const name = useId();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [size, setSize] = useState<TextSizeChoice>("normal");
  const [theme, setTheme] = useState<ThemeChoice>("dark");

  useEffect(() => {
    setSize(settingsTextSize.read());
    setTheme(settingsTheme.read());
    const dismiss = (event: PointerEvent) => {
      const details = disclosure.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  const select = (next: TextSizeChoice) => {
    if (onPreviewSize) {
      settingsTextSize.setDom(next);
      onPreviewSize(next);
    } else {
      settingsTextSize.apply(next);
      setSize(next);
    }
  };

  const selectTheme = (next: ThemeChoice) => {
    if (onPreviewTheme) {
      settingsTheme.setDom(next);
      onPreviewTheme(next);
    } else {
      settingsTheme.apply(next);
      setTheme(next);
    }
  };

  return (
    <details
      ref={disclosure}
      className="ob-text-size"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        trigger.current?.focus();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
    >
      <summary ref={trigger} aria-label="Appearance and text size">Aa</summary>
      <div className="ob-text-size-options card">
        <fieldset>
          <legend>Theme</legend>
          {settingsTheme.options.map(({ value, label }) => (
            <label key={value}>
              <input type="radio" name={`${name}-theme`} checked={(previewTheme ?? theme) === value} onChange={() => selectTheme(value)} />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Text size</legend>
          {settingsTextSize.options.map(({ value, label }) => (
            <label key={value}>
              <input type="radio" name={name} checked={(previewSize ?? size) === value} onChange={() => select(value)} />
              {label}
            </label>
          ))}
        </fieldset>
      </div>
    </details>
  );
}
