"use client";

import { useEffect, useId, useRef, useState } from "react";
import { settingsTextSize, type TextSizeChoice } from "@/lib/settingsTextSize";

export function OnboardingTextSize({ previewSize, onPreviewSize }: {
  previewSize?: TextSizeChoice;
  onPreviewSize?: (size: TextSizeChoice) => void;
}) {
  const name = useId();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [size, setSize] = useState<TextSizeChoice>("normal");

  useEffect(() => {
    setSize(settingsTextSize.read());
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
      <summary ref={trigger} aria-label="Text size">Aa</summary>
      <fieldset className="ob-text-size-options card">
        <legend>Text size</legend>
        {settingsTextSize.options.map(({ value, label }) => (
          <label key={value}>
            <input type="radio" name={name} checked={(previewSize ?? size) === value} onChange={() => select(value)} />
            {label}
          </label>
        ))}
      </fieldset>
    </details>
  );
}
