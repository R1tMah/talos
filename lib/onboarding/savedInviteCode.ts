const KEY = "talos.inviteCode";

/**
 * The invite code from a personal link, kept in this browser's storage so it outlives the
 * install step where storage carries over: an app installed from Chrome on Android shares
 * Chrome's storage, so signup inside it is still prefilled. A Home Screen app on iPhone has
 * storage of its own and starts empty, which is why the install screen also shows the code.
 * Storage can be off (private modes); then nothing is kept and nothing breaks.
 */
export const savedInviteCode = {
  get(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(code: string) {
    try {
      localStorage.setItem(KEY, code);
    } catch {}
  },
  clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {}
  },
};
