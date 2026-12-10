import { NotificationSettings } from "@/components/NotificationSettings";
import { ScreenHeader } from "@/components/ui";

/** Settings > Notifications: push on this device, and which kinds go out when. */
export default function NotificationsPage() {
  return (
    <main className="screen">
      <ScreenHeader title="Notifications" back="/settings" />
      <NotificationSettings />
    </main>
  );
}
