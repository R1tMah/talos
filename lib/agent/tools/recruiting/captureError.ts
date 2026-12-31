import { normalizeCapture } from "@/lib/capture/normalizeCapture";

/**
 * The capture contract's check (normalizeCapture) on what Chat would save: the same
 * "Organization is required." / 300-character rules as every other path. A role not given yet
 * is checked when it's filled in.
 */
export function captureError(company: string, role: string | null): string | null {
  const n = normalizeCapture({ employer: company, role: role ?? "-" }, "chat");
  return n.ok ? null : n.error;
}
