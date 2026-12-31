import webpush from "web-push";
import type { Db } from "../agent/tools/Db";
import type { PushPayload } from "./types";
import { vapid } from "./vapid";

export interface PushSub {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SendResult {
  ok: number;
  gone: number;
  failed: number;
}

/**
 * Sends one notification to each device. A 404 or 410 means the subscription is gone for
 * good: its row is soft-deleted. Any other failure is logged (status and push service
 * host only, never the endpoint) and the other devices still get theirs.
 */
export async function sendPush(admin: Db, subs: PushSub[], payload: PushPayload, ttlSec = 12 * 3600): Promise<SendResult> {
  const keys = vapid();
  if (!keys) throw new Error("VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set");
  const body = JSON.stringify(payload);
  const outcomes = await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          vapidDetails: keys, TTL: ttlSec, urgency: "normal",
        });
        return "ok" as const;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) return "gone" as const;
        console.error(`[push] ${new URL(s.endpoint).host} failed: ${status ?? String((e as Error).message ?? e).slice(0, 200)}`);
        return "failed" as const;
      }
    }),
  );
  const ids = (o: string) => subs.filter((_, i) => outcomes[i] === o).map((s) => s.id);
  const now = new Date().toISOString();
  const [ok, gone] = [ids("ok"), ids("gone")];
  if (ok.length) await admin.from("push_subscriptions").update({ last_ok_at: now }).in("id", ok);
  if (gone.length) await admin.from("push_subscriptions").update({ deleted_at: now }).in("id", gone);
  return { ok: ok.length, gone: gone.length, failed: ids("failed").length };
}
