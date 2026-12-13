import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui";
import { connectSession } from "@/lib/oauth/connectSession";
import { readClient } from "@/lib/oauth/readClient";
import { unseal } from "@/lib/oauth/unseal";

export const metadata: Metadata = { title: "Connect an app · TALOS" };

/**
 * The OAuth consent screen. /api/oauth/authorize sends the signed-in user here with the checked
 * request, signed; Allow and Cancel post it back there, which decides again and issues the code.
 * It names the account, so someone with two knows which one the app gets.
 */
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const [consent, session] = await Promise.all([unseal(request, "consent"), connectSession()]);
  const client = consent ? await readClient(consent.cid) : null;

  const notice = (text: string) => (
    <main className="screen">
      <ScreenHeader title="Connect an app" />
      <div className="card">
        <p style={{ margin: 0 }}>{text}</p>
      </div>
    </main>
  );
  if (session.status === "signed_out") return notice("Sign in to TALOS and start again from the app.");
  if (session.status === "disabled") return notice("This TALOS account is paused.");
  if (session.status === "ai_off") return notice("Connecting an AI app is off for this TALOS account.");
  if (!consent || !client || consent.uid !== session.userId) return notice("This request expired. Start again from the app.");

  return (
    <main className="screen">
      <ScreenHeader title="Connect an app" />
      <form className="card" method="post" action="/api/oauth/authorize">
        <input type="hidden" name="request" value={request} />
        <p style={{ margin: 0 }}>
          Allow <b>{client.name}</b> to use your TALOS tools?
        </p>
        {session.email && (
          <p style={{ margin: "var(--s-2) 0 0" }}>
            It connects the TALOS account <b>{session.email}</b>. Wrong account? Sign out of TALOS and start again from the app.
          </p>
        )}
        <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "var(--s-2) 0 0" }}>
          It can read and log entries in this account until you disconnect it in that app. It returns to{" "}
          {new URL(consent.ru as string).hostname}.
        </p>
        <div className="sheet-actions">
          <button type="submit" name="decision" value="cancel" className="btn btn-ghost">
            Cancel
          </button>
          <button type="submit" name="decision" value="allow" className="btn btn-primary">
            Allow
          </button>
        </div>
      </form>
    </main>
  );
}
