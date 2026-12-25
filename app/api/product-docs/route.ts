import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/access/ownerDb";
import { readProductDocs } from "@/lib/readProductDocs";

/** Settings > Talos > Copy app context: NOW, PRODUCT, DECISIONS and ROADMAP as markdown. Owner only. */
export async function GET() {
  const owner = await ownerDb();
  if (owner instanceof NextResponse) return owner;
  return new NextResponse(await readProductDocs(), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
}
