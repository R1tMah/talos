import { clearUserStorage } from "./clearUserStorage";

export const STORAGE_OWNER_KEY = "talos.storageOwner";

/**
 * Whether this browser's saved data belonged to another account than `userId`; if so it's cleared
 * and `userId` becomes the owner. A browser with no owner recorded (before this existed) adopts
 * the signed-in user without clearing.
 */
export function storageOwnerChanged(userId: string): boolean {
  try {
    const owner = localStorage.getItem(STORAGE_OWNER_KEY);
    if (owner === userId) return false;
    if (owner) clearUserStorage();
    localStorage.setItem(STORAGE_OWNER_KEY, userId);
    return !!owner;
  } catch {
    return false;
  }
}
