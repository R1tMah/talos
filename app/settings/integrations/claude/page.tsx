import { ConnectorSteps } from "@/components/onboarding/ConnectorSteps";
import { ScreenHeader } from "@/components/ui";

/** Settings > Integrations > Log from Claude or Gemini: how to connect them. */
export default function ConnectClaudePage() {
  return (
    <main className="screen">
      <ScreenHeader title="Claude or Gemini" back="/settings/integrations" />
      <section className="card ob-card">
        <ConnectorSteps />
      </section>
    </main>
  );
}
