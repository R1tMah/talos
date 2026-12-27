// The status screens see: the switch hides only on a device that can't use PRF with the mode off.
import { describe, expect, it } from "vitest";
import type { KeyRecord } from "@/lib/privateJournals/KeyRecord";
import type { PrivateKeys } from "@/lib/privateJournals/PrivateKeys";
import { privateJournalsStatus as status } from "@/lib/privateJournals/privateJournalsStatus";

const record = {} as KeyRecord;
const keys = {} as PrivateKeys;
const snap = (s: { record?: KeyRecord; keys?: PrivateKeys; failed?: boolean }) => ({ userId: "u", record: s.record ?? null, keys: s.keys ?? null, failed: s.failed ?? false });

describe("privateJournalsStatus", () => {
  it("is loading until the keys and the browser have answered, or when the key read failed", () => {
    expect(status(null, true, false)).toBe("loading");
    expect(status(snap({}), undefined, false)).toBe("loading");
    expect(status(snap({ failed: true }), true, false)).toBe("loading");
  });
  it("off, or unsupported when the browser says no PRF or a passkey gave none", () => {
    expect(status(snap({}), true, false)).toBe("off");
    expect(status(snap({}), null, false)).toBe("off");
    expect(status(snap({}), false, false)).toBe("unsupported");
    expect(status(snap({}), true, true)).toBe("unsupported");
  });
  it("on: locked or unlocked on every device, PRF or not (the recovery key still works)", () => {
    expect(status(snap({ record }), false, true)).toBe("locked");
    expect(status(snap({ record, keys }), false, false)).toBe("unlocked");
  });
});
