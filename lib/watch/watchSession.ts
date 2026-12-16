import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/access/ownerDb";
import { sessionUser } from "@/lib/agent/server";
import { FLAGS } from "@/lib/flags";

export async function watchSession() {
  if (!FLAGS.betaWatch) return ownerDb();
  return (await sessionUser()) ?? NextResponse.json({ error: "unauthorized" }, { status: 401 });
}
