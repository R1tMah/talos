import { notFound } from "next/navigation";
import { ConnectorSteps } from "@/components/onboarding/ConnectorSteps";
import { ScreenHeader } from "@/components/ui";
import { FLAGS } from "@/lib/flags";

/** The connector's setup on its own, for the day-2/3 banner after a first log in Chat. */
export default function ConnectorPage() {
  if (!FLAGS.onboarding) notFound();
  return (
    <main className="screen">
      <ScreenHeader title="Log from Claude or Gemini" back="/" />
      <section className="card ob-card">
        <ConnectorSteps />
      </section>
    </main>
  );
}
