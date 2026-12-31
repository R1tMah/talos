import { expect, it } from "vitest";
import { orNull } from "@/lib/orNull";

it("sends null for nothing, empty or blank, and anything else exactly as typed", () => {
  expect(orNull(null)).toBeNull();
  expect(orNull(undefined)).toBeNull();
  expect(orNull("")).toBeNull();
  expect(orNull("  \n")).toBeNull();
  expect(orNull(" note ")).toBe(" note ");
  expect(orNull("2026-12-31")).toBe("2026-12-31");
});
