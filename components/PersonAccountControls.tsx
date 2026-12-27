import { Disclosure } from "@/components/Disclosure";
import { IconSliders } from "@/components/Icons";

/** What the account controls do, folded closed under them. */
export function PersonAccountControls() {
  return (
    <Disclosure icon={<IconSliders size={18} />} title="What these controls do" summary="Default caps $2 a day, $20 a month">
      <ul className="about-section" style={{ margin: 0, paddingLeft: "var(--s-5)" }}>
        <li>Each user but you has a daily and a monthly Claude cap ($2 and $20 unless you change them); over one, Claude features refuse them until it resets.</li>
        <li>The AI switch turns off every Claude feature for a user: chat answers from its rules alone (Quick log), and nothing they write is sent to Anthropic. People can also switch their own in Settings &gt; AI, and this shows their choice.</li>
        <li>Revoke tokens signs a user out of the connector and the Chrome extension and leaves the app working.</li>
        <li>Disable also pauses the account: paid features refuse it at once and it can&rsquo;t sign in. Re-enable undoes that.</li>
      </ul>
    </Disclosure>
  );
}
