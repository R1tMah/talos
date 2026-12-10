import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/agent/server";
import { vapid } from "@/lib/push/vapid";

/** The VAPID public key the device subscribes with. Served here so it lives in one env var, not a NEXT_PUBLIC_ copy. */
export async function GET() {
  if (!(await ownerDb())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const keys = vapid();
  if (!keys) return NextResponse.json({ error: "VAPID keys are not set" }, { status: 500 });
  return NextResponse.json({ publicKey: keys.publicKey });
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v : null);

/** Enable on this device: saves the browser's PushSubscription ({ endpoint, keys: { p256dh, auth } }). */
export async function POST(req: Request) {
  const db = await ownerDb();
  if (!db) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = str(body?.endpoint, 2048), p256dh = str(body?.keys?.p256dh, 512), auth = str(body?.keys?.auth, 512);
  if (!endpoint?.startsWith("https://") || !p256dh || !auth) return NextResponse.json({ error: "bad subscription" }, { status: 400 });
  const device = req.headers.get("user-agent")?.slice(0, 300) ?? null;
  const { error } = await db.rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_device: device });
  if (error) return NextResponse.json({ error: "couldn't save" }, { status: 500 });
  return NextResponse.json({ status: "saved" });
}

/** Turn off on this device: { endpoint }. */
export async function DELETE(req: Request) {
  const db = await ownerDb();
  if (!db) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const endpoint = str(((await req.json().catch(() => null)) as { endpoint?: unknown } | null)?.endpoint, 2048);
  if (!endpoint) return NextResponse.json({ error: "bad endpoint" }, { status: 400 });
  const { error } = await db.rpc("remove_push_subscription", { p_endpoint: endpoint });
  if (error) return NextResponse.json({ error: "couldn't remove" }, { status: 500 });
  return NextResponse.json({ status: "saved" });
}
