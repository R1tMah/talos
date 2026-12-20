import { GroupIcon } from "@/components/GroupIcon";
import { IconCheck } from "@/components/Icons";
import { HEALTH_FOCUS_OPTIONS } from "@/lib/health/HEALTH_FOCUS_OPTIONS";
import type { HealthFocus } from "@/lib/health/HealthFocus";

export function HealthFocusChoices({ focus, onToggle }: {
  focus: readonly HealthFocus[];
  onToggle: (key: HealthFocus) => void;
}) {
  return (
    <ul className="ob-intents" aria-label="What you want to track">
      {HEALTH_FOCUS_OPTIONS.map((o) => {
        const on = focus.includes(o.key);
        return (
          <li key={o.key} data-done={on ? "" : undefined}>
            <button type="button" role="checkbox" aria-checked={on} className="ob-intent" onClick={() => onToggle(o.key)}>
              <span className="ob-intent-icon"><GroupIcon name={o.icon} /></span>
              <span className="ob-intent-text">
                <span className="ob-intent-label">{o.label}</span>
                <span className="ob-intent-desc">{o.description}</span>
              </span>
              <span className="ob-tick">{on && <IconCheck />}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
