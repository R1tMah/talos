import { NextResponse } from "next/server";
import { extensionPackage } from "@/lib/extension/extensionPackage";
import { sessionUser } from "@/lib/sessionUser";

/**
 * Settings > Chrome add-on > Download: the add-on to load unpacked, for anyone signed in. Not
 * under /api/extension/, which the proxy lets through without a session for the add-on itself.
 */
export async function GET() {
  if (!(await sessionUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { name, zip } = extensionPackage();
  return new NextResponse(new Uint8Array(zip), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
