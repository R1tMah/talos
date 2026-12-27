import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy policy · TALOS" };

const UPDATED = "December 27, 2026";
const CONTACT = "rimahapatra7@gmail.com";

/** Public (no login), so Google's OAuth consent screen can link to it. */
export default function PrivacyPage() {
  return (
    <main className="screen legal">
      <h1>Privacy policy</h1>
      <p className="faint">Last updated {UPDATED}</p>

      <p>
        TALOS is a personal tracking app built and run by one person, its owner. A few friends use it by
        invitation. This note says plainly what it keeps about you, where, who can see it, and how to delete it.
      </p>

      <h2>What&rsquo;s stored</h2>
      <p>
        Everything you put in: food, weight, workouts and runs, journals and notes, reminders, job applications
        and the resumes and files you attach, letters, spending, your chats with TALOS and the cards they made,
        and your settings. If you connect Google or Plaid, the data described below too. TALOS also keeps an
        Undo log of your changes, so Undo works.
      </p>

      <h2>What the owner sees about how you use TALOS</h2>
      <p>
        To learn whether TALOS is working for people, the owner can see a few facts about your account. They
        don&rsquo;t include what you wrote:
      </p>
      <ul>
        <li>
          the steps you took during first-time setup, such as which trackers you turned on and whether you made a
          Season (for a Season, only how long it was);
        </li>
        <li>when you last signed in or saved something;</li>
        <li>how many entries you have in each tracker, and the date of the latest;</li>
        <li>how much your chats used Claude (counts only).</li>
      </ul>
      <p>
        This holds for private journals too. The owner can see that you wrote an entry and when, but never its
        words. No outside analytics or tracking service is used.
      </p>

      <h2>Where</h2>
      <p>
        In one Supabase project (database, sign-in and file storage). The app runs on Vercel. Each row and file
        is tied to your account, and the database only lets your account read it.
      </p>

      <h2>Who can see it</h2>
      <p>
        The owner runs the database, so they can technically see everything in it. They won&rsquo;t look at your
        data unless you ask them to, for example to fix something. Nothing is sold, shared for advertising, or
        given to anyone beyond the services named here.
      </p>

      <h2>What goes to Anthropic</h2>
      <p>
        TALOS uses Anthropic&rsquo;s API (Claude) to understand what you type. These are sent to it: your chat
        messages, with the context they need (such as your saved foods and today&rsquo;s entries); photos of food
        labels you scan; lessons and mock interviews you run; and, if Inbox updates is on, the job-application
        emails described below. Under Anthropic&rsquo;s commercial terms, what the API receives isn&rsquo;t used to
        train its models by default. Anthropic keeps it for a limited time (usually up to 30 days), longer only if
        its safety systems flag it or the law requires.
      </p>

      <h2>Google user data</h2>
      <p>
        Google is off until you turn it on in Settings and sign in with Google. TALOS then asks Google for access
        to your calendar and to your Gmail as described here, and receives your Google account&rsquo;s email
        address, to show which account is connected.
      </p>
      <ul>
        <li>
          <b>Calendar (read, and add, change or delete events):</b> TALOS reads your list of calendars (names and
          colors) and the events on the calendars you choose (title, start and end time, location and the
          event&rsquo;s link), from today through the next 7 days, and shows them on the Watch tab as Google gives
          them. It adds, edits or deletes an event only when you ask: by saving the event form, or by confirming a
          calendar card in Chat. It never changes events on its own. Calendar data isn&rsquo;t sent to Anthropic.
        </li>
        <li>
          <b>Gmail, send (gmail.send):</b> sends you the weekly summary and your letters to yourself, from your own
          address to that same address, only if you turn them on. It sends to no one else.
        </li>
        <li>
          <b>Gmail, read (gmail.readonly), for Inbox updates:</b> if you turn it on, TALOS searches your mail for
          job-application emails (confirmations, assessment and interview invites, rejections) that arrived since
          its last look. For each one it finds, the sender, subject and the start of the text go to Anthropic&rsquo;s
          API to label it, and TALOS proposes a change to your Applications for you to accept or dismiss. It keeps
          only the email&rsquo;s id and label, and, while a proposal is open, the company, role, sender, subject and
          date. It can&rsquo;t change, label, send or delete mail.
        </li>
        <li>
          <b>Storage:</b> the latest week of events and Google&rsquo;s refresh token are kept in the database. The
          token can only be read by the app&rsquo;s server, never by the browser.
        </li>
        <li>
          <b>Sharing:</b> Google data is not sold, not used for advertising, not used to train AI or
          machine-learning models, and not shared with anyone except as needed for the features above (Anthropic,
          for Inbox updates only).
        </li>
        <li>
          <b>Removing access:</b> &ldquo;Disconnect&rdquo; in the calendar&rsquo;s settings revokes the token at
          Google and deletes it here. You can also remove access at{" "}
          <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>.
        </li>
      </ul>
      <p>
        TALOS&rsquo;s use of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>,
        including the Limited Use requirements.
      </p>

      <h2>Bank data (Plaid)</h2>
      <p>
        Off unless you turn it on. If you link a bank through Plaid, TALOS stores the transactions, balances and
        holdings Plaid returns, for the Finances tab. Plaid&rsquo;s own privacy policy covers what Plaid does.
        Removing a connection tells Plaid to drop it and deletes its synced data here.
      </p>

      <h2>Other services</h2>
      <ul>
        <li>
          <b>Push notifications:</b> if you allow them, TALOS keeps your browser&rsquo;s push address and sends
          short notifications (such as an overdue reminder) through your browser&rsquo;s push service, encrypted.
        </li>
        <li>
          <b>Chess:</b> if you set a chess.com username, TALOS reads your public games from chess.com.
        </li>
        <li>
          <b>Watch tab:</b> weather, transit, sports and news come from public services. Only what a lookup needs
          is sent, such as a place name you saved.
        </li>
        <li>
          <b>Connector:</b> an AI assistant (Claude or Gemini) can be connected to TALOS to read and add entries.
          Anyone with an account can connect their own, and it sees only that account&rsquo;s data. What an
          assistant reads then falls under that assistant&rsquo;s own terms.
        </li>
      </ul>

      <h2>Deleting your data</h2>
      <p>
        Settings &gt; Account &gt; Delete account deletes everything above for good: your entries, chats, files,
        settings, Google and Plaid connections (revoked at their end too), push addresses, and your sign-in. It
        can&rsquo;t be undone, so export first if you want a copy (Settings &gt; Data). A record that an account was
        deleted (its id, when, and how many rows and files) is kept, with nothing else. You can also ask the owner
        to delete it for you. What Anthropic received is kept by Anthropic as described above.
      </p>

      <h2>Contact</h2>
      <p>
        Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
      </p>
    </main>
  );
}
