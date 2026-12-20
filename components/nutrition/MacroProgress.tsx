import { grams } from "@/lib/nutrition/grams";
import { remainingText } from "@/lib/nutrition/remainingText";

export function MacroProgress({ label, target, amount, missing }: {
  label: string;
  target: number;
  amount: number | null;
  missing: boolean;
}) {
  const progress = amount == null ? null : Math.min(amount, target);
  return (
    <div>
      <div className="nl-big num">
        {amount == null ? "—" : grams(amount)} <small>g {label.toLowerCase()}</small>
      </div>
      <div className="nl-target num">
        {amount == null
          ? `Target ${grams(target)} g · No ${label.toLowerCase()} logged`
          : `of ${grams(target)} g · ${remainingText(amount, target, grams, " g")}`}
      </div>
      {amount != null && progress != null && (
        <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={target}
          aria-valuenow={progress} aria-valuetext={`${grams(amount)} of ${grams(target)} grams logged`}>
          <div style={{ width: `${progress / target * 100}%` }} />
        </div>
      )}
      {missing && amount != null && <div className="nl-target">Based on entries with {label.toLowerCase()} recorded</div>}
    </div>
  );
}
