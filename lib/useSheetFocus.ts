"use client";

import { useInsertionEffect, useLayoutEffect, useRef, type RefObject } from "react";

const stack: HTMLElement[] = [];
const candidates = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]';

function tabbable(sheet: HTMLElement) {
  return [...sheet.querySelectorAll<HTMLElement>(candidates)].filter((node) =>
    node.tabIndex >= 0 && !node.matches(":disabled") && !node.closest("[inert]") &&
    node.getClientRects().length > 0 && !["hidden", "collapse"].includes(getComputedStyle(node).visibility),
  );
}

export function useSheetFocus(ref: RefObject<HTMLDivElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  const openerRef = useRef<Element | null>(null);
  // Capture the launcher before a descendant's React autoFocus runs during commit.
  useInsertionEffect(() => { openerRef.current = document.activeElement; }, []);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);

  useLayoutEffect(() => {
    const sheet = ref.current;
    if (!sheet) return;
    const opener = openerRef.current;
    stack.push(sheet);
    const top = () => stack.at(-1) === sheet;
    const focusFirst = () => (tabbable(sheet)[0] ?? sheet).focus({ preventScroll: true });
    if (!sheet.contains(document.activeElement)) focusFirst();
    const onFocus = (event: FocusEvent) => {
      if (!top() || !(event.target instanceof Element) || sheet.contains(event.target)) return;
      // A newly mounted sheet can autofocus before its layout effect joins the stack.
      const entering = event.target.closest<HTMLElement>(".sheet[aria-modal=true]");
      if (entering && !stack.includes(entering)) return;
      focusFirst();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!top() || event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      }
      if (event.key !== "Tab") return;
      const nodes = tabbable(sheet);
      const index = nodes.findIndex((node) => node === document.activeElement);
      if (index < 0 || (event.shiftKey ? index === 0 : index === nodes.length - 1)) {
        event.preventDefault();
        (event.shiftKey ? nodes.at(-1) ?? sheet : nodes[0] ?? sheet).focus();
      }
    };
    document.addEventListener("focusin", onFocus);
    window.addEventListener("keydown", onKey);
    return () => {
      const wasTop = top();
      stack.splice(stack.indexOf(sheet), 1);
      document.removeEventListener("focusin", onFocus);
      window.removeEventListener("keydown", onKey);
      if (!wasTop) return;
      const remaining = stack.at(-1);
      if (opener instanceof HTMLElement && opener.isConnected && !sheet.contains(opener) &&
          (!remaining || remaining.contains(opener))) {
        opener.focus({ preventScroll: true });
      } else if (remaining) {
        (tabbable(remaining)[0] ?? remaining).focus({ preventScroll: true });
      }
    };
  }, [ref]);
}
