"use client";

import { useEffect } from "react";
import { isEditable } from "@/lib/isEditable";
import { keyboardHeight } from "@/lib/keyboardHeight";

/**
 * iOS keeps the layout viewport full-height when the keyboard opens, so
 * fixed-bottom UI would sit behind it. Track the visual viewport and expose
 * the keyboard height as --kb, plus `kb-open` on <html> to hide the tab bar.
 */
export function KeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const kb = keyboardHeight(window.innerHeight, vv, isEditable(document.activeElement as HTMLElement | null));
      const root = document.documentElement;
      root.style.setProperty("--kb", `${kb}px`);
      root.classList.toggle("kb-open", kb > 80);
    };
    // Focus moves before the keyboard finishes animating, and iOS may report the viewport late
    // (or not at all) on returning to the app, so measure again once things settle.
    let timers: ReturnType<typeof setTimeout>[] = [];
    const settle = () => {
      update();
      timers.forEach(clearTimeout);
      timers = [100, 400].map((ms) => setTimeout(update, ms));
    };
    const onVisible = () => document.visibilityState === "visible" && settle();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    document.addEventListener("focusin", settle);
    document.addEventListener("focusout", settle);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", settle);
    window.addEventListener("focus", settle);
    update();
    return () => {
      timers.forEach(clearTimeout);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.removeEventListener("focusin", settle);
      document.removeEventListener("focusout", settle);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", settle);
      window.removeEventListener("focus", settle);
    };
  }, []);
  return null;
}
