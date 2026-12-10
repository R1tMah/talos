import { deviceState, type DeviceState } from "@/lib/push/deviceState";

/** Whether this device can take push and is subscribed, with its subscription. Browser only. */
export async function readPushDevice(): Promise<{ state: DeviceState; sub: PushSubscription | null }> {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  let sub: PushSubscription | null = null;
  if (supported) {
    const reg = await navigator.serviceWorker.getRegistration("/");
    sub = (await reg?.pushManager.getSubscription()) ?? null;
  }
  const permission = "Notification" in window ? Notification.permission : null;
  return { state: deviceState({ ios, standalone, supported, permission, subscribed: !!sub }), sub };
}
