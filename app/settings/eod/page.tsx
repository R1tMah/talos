import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { EodSettings } from "@/components/EodSettings";
import { EodStartHour } from "@/components/EodStartHour";

/** Settings > End of day: when the EOD button shows, the questions "EOD" asks in chat, and where each answer goes. */
export default function EodSettingsPage() {
  return (
    <main className="screen">
      <AdvancedSettingsHeader title="End of day" />
      <EodStartHour />
      <EodSettings />
    </main>
  );
}
