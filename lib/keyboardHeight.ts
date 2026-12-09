/**
 * How much of the screen the on-screen keyboard covers, in px. The keyboard can only be up
 * while a text field has focus, so with none focused it's 0, whatever the visual viewport
 * says: iOS doesn't always report the keyboard closing (after switching apps or locking the
 * phone with it up), which left the chat box floating at the old keyboard height.
 */
export function keyboardHeight(innerHeight: number, viewport: { height: number; offsetTop: number }, editing: boolean): number {
  if (!editing) return 0;
  return Math.max(0, Math.round(innerHeight - viewport.height - viewport.offsetTop));
}
