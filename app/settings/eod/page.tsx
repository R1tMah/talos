import { ScreenHeader } from "@/components/ui";
import { EodSettings } from "@/components/EodSettings";
import { EodStartHour } from "@/components/EodStartHour";

/** Settings > End of day: when the EOD button shows, the questions "EOD" asks in chat, and where each answer goes. */
export default function EodSettingsPage() {
  return (
    <main className="screen">
      <ScreenHeader title="End of day" back="/settings" />
      <EodStartHour />
      <EodSettings />
    </main>
  );
}
