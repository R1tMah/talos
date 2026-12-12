// A new user's timezone comes from the device they start setup on, not the New York default.
import { describe, expect, it, vi } from "vitest";
import { recordStart } from "@/lib/onboarding/recordStart";

const deps = (timezone: string | undefined, fail = false) => ({
  setStartedOn: vi.fn(async () => {}),
  setTimezone: vi.fn(async () => {
    if (fail) throw new Error("down");
  }),
  timezone,
});

describe("recordStart", () => {
  it("saves the device kind and the device's timezone", async () => {
    const d = deps("America/Los_Angeles");
    await recordStart("phone", d);
    expect(d.setStartedOn).toHaveBeenCalledWith("phone");
    expect(d.setTimezone).toHaveBeenCalledWith("America/Los_Angeles");
  });

  it("leaves the timezone alone when the browser doesn't say", async () => {
    const d = deps(undefined);
    await recordStart("computer", d);
    expect(d.setStartedOn).toHaveBeenCalledWith("computer");
    expect(d.setTimezone).not.toHaveBeenCalled();
  });

  it("a failed save doesn't throw: setup goes on", async () => {
    await expect(recordStart("phone", deps("Europe/London", true))).resolves.toBeUndefined();
  });
});
