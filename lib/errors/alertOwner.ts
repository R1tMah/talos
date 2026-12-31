import type { Db } from "../agent/tools/Db";
import { OWNER_ID } from "../ownerId";
import { clip } from "../push/clip";
import { sendPush } from "../push/sendPush";
import { vapid } from "../push/vapid";

/**
 * Pushes "a new kind of error" to every device of the owner's. log_app_error decides when
 * (the first of its kind in 30 days, at most once an hour); this only sends. Without VAPID
 * keys or a device there's nothing to send to, and that's fine: Settings > Errors still has it.
 */
export async function alertOwner(admin: Db, e: { message: string; route: string | null; userId: string | null }) {
  if (!vapid()) return;
  const subs = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", OWNER_ID).is("deleted_at", null);
  if (subs.error || !subs.data.length) return;
  const who = e.userId == null ? "signed out" : e.userId === OWNER_ID ? "you" : `user ${e.userId.slice(0, 8)}`;
  await sendPush(admin, subs.data, {
    title: "New error in TALOS",
    body: clip(`${e.message} · ${e.route ?? "?"} · ${who}`, 180),
    tag: "app-error",
    url: "/settings/errors",
  }, 24 * 3600);
}
