import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui";
import { ownerSession } from "@/lib/oauth/ownerSession";
import { readClient } from "@/lib/oauth/readClient";
import { unseal } from "@/lib/oauth/unseal";

export const metadata: Metadata = { title: "Connect an app · TALOS" };

/**
 * The OAuth consent screen. /api/oauth/authorize sends the owner here with the checked request,
 * signed; Allow and Cancel post it back there, which decides again and issues the code.
 */
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const [consent, session] = await Promise.all([unseal(request, "consent"), ownerSession()]);
  const client = consent ? await readClient(consent.cid) : null;

  const notice = (text: string) => (
    <main className="screen">
      <ScreenHeader title="Connect an app" />
      <div className="card">
        <p style={{ margin: 0 }}>{text}</p>
      </div>
    </main>
  );
  if (session.status !== "owner") return notice("This TALOS belongs to someone else.");
  if (!consent || !client || consent.uid !== session.userId) return notice("This request expired. Start again from the app.");

  return (
    <main className="screen">
      <ScreenHeader title="Connect an app" />
      <form className="card" method="post" action="/api/oauth/authorize">
        <input type="hidden" name="request" value={request} />
        <p style={{ margin: 0 }}>
          Allow <b>{client.name}</b> to use your TALOS tools?
        </p>
        <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "var(--s-2) 0 0" }}>
          It will read and log your entries the way Claude does, until TALOS_MCP_TOKEN changes. It returns to{" "}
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
