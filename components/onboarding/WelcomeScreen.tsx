"use client";

import { useState } from "react";
import styles from "./welcomeScreen.module.css";

export function WelcomeScreen({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  const [leaving, setLeaving] = useState(false);
  // The screen steps back and fades before the next one comes in, unless motion is reduced.
  const leave = (to: () => void) => {
    if (leaving) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return to();
    setLeaving(true);
    setTimeout(to, 240); // the leave animation in welcomeScreen.module.css
  };
  return (
    <main className={styles.screen} data-leaving={leaving ? "" : undefined}>
      <div className={styles.content}>
        <p className={styles.brand}>TALOS</p>
        <h1>Life happens in seasons.</h1>
        <div className={styles.copy}>
          <p>Different chapters of your life bring different priorities, goals, and experiences.</p>
          <p>TALOS lets you run the systems to achieve your goals without losing the intentionality that brought you here.</p>
          <p>Set seasonal goals, track what matters, and reflect on your progress in one place.</p>
        </div>
        <p className={styles.closing}>Less time managing your life. More time living it.</p>
        <div className={styles.actions}>
          <button type="button" className="btn btn-primary" onClick={() => leave(onStart)}>Get started</button>
          <p>Already have an account? <button type="button" className={styles.signIn} onClick={() => leave(onSignIn)}>Sign in</button></p>
        </div>
      </div>
    </main>
  );
}
