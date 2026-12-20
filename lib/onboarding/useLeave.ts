import { useState } from "react";

/**
 * The welcome screen's exit: the screen steps back and fades (data-leaving, in
 * welcomeScreen.module.css), then `to` runs. Straight away when motion is reduced. `to` should
 * unmount the screen, since nothing clears `leaving`.
 */
export function useLeave() {
  const [leaving, setLeaving] = useState(false);
  const leave = (to: () => void) => {
    if (leaving) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return to();
    setLeaving(true);
    setTimeout(to, 240); // the leave animation's length
  };
  return { leaving, leave };
}
