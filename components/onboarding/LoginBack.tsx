import { IconBack } from "@/components/Icons";

/** Back on the signed-out screens, placed like onboarding's Back (top left of the hero). */
export function LoginBack({ onBack }: { onBack: () => void }) {
  return (
    <div className="ob-top">
      <button type="button" className="ob-back" onClick={onBack}>
        <IconBack size={18} /> Back
      </button>
    </div>
  );
}
