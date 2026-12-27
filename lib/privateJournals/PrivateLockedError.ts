/** A private journal or Season write, or an export, on a device that hasn't unlocked. */
export class PrivateLockedError extends Error {
  constructor(what = "Unlock your private journals first.") {
    super(what);
    this.name = "PrivateLockedError";
  }
}
