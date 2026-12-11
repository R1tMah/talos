import { NextResponse } from "next/server";
import { OverCapError } from "./OverCapError";

/** The 429 for a route whose Claude call was refused over the cap; null for any other error. */
export function overCapResponse(e: unknown): NextResponse<{ error: string }> | null {
  return e instanceof OverCapError ? NextResponse.json({ error: e.message }, { status: 429 }) : null;
}
