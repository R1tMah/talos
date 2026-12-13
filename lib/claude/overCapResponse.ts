import { NextResponse } from "next/server";
import { isClaudeRefused } from "./isClaudeRefused";

/** The answer for a route whose Claude call was refused (429 over the cap, 403 AI off); null for any other error. */
export function overCapResponse(e: unknown): NextResponse<{ error: string }> | null {
  return isClaudeRefused(e) ? NextResponse.json({ error: e.message }, { status: e.status }) : null;
}
