import { notFound } from "next/navigation";
import { ConnectorSteps } from "@/components/onboarding/ConnectorSteps";
import { ScreenHeader } from "@/components/ui";
import { FLAGS } from "@/lib/flags";

/** The connector's setup on its own, from Settings suggestions or the day-2/3 banner. */
export default async function ConnectorPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  if (!FLAGS.onboarding) notFound();
  const { from } = await searchParams;
  return (
    <main className="screen">
      <ScreenHeader title="Log from Claude or Gemini" back={from === "settings" ? "/settings" : "/"} />
      <section className="card ob-card">
        <ConnectorSteps />
      </section>
    </main>
  );
}
