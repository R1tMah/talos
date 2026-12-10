import { pushApi } from "./pushApi";
import { urlBase64ToUint8Array } from "@/lib/push/urlBase64ToUint8Array";

/**
 * Asks for permission, subscribes this device and saves the subscription on the server.
 * "denied" when permission wasn't granted; throws with a reason when a later step fails.
 * Call it straight from a tap: iOS only shows the permission prompt for a user gesture.
 */
export async function subscribePush(): Promise<"subscribed" | "denied"> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const key = await pushApi("/api/push/subscription", "GET");
  if (!key.ok || !key.out.publicKey) throw new Error(key.out.error ?? "couldn't get the server's key");
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key.out.publicKey) }));
  const saved = await pushApi("/api/push/subscription", "POST", sub.toJSON());
  if (!saved.ok) throw new Error(saved.out.error ?? "couldn't save");
  return "subscribed";
}
