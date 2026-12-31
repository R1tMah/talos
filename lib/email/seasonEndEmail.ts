import { addDays, fmtFullDay } from "@/lib/date";
import { seasonRange } from "@/lib/seasons";

export type SeasonEndKind = "first" | "nudge";

/**
 * The end-of-season email: the season's name, its dates, one line and a link to the recap.
 * It takes only a name and dates, so no Season text (plan, updates, reviews) can reach it: with
 * private journals on the server couldn't read that anyway, and email must never carry it.
 * `today` is the user's logical day when it's sent. Pure.
 */
export function seasonEndEmail(
  season: { name: string; startsOn: string | null; endsOn: string },
  opts: { today: string; kind: SeasonEndKind; appUrl: string | null },
): { subject: string; text: string; html: string } {
  const { name, startsOn, endsOn } = season;
  const when = opts.today === addDays(endsOn, 1) ? "yesterday" : `on ${fmtFullDay(endsOn)}`;
  const line = opts.kind === "first"
    ? `${name} ended ${when}. Open TALOS to look back.`
    : `${name} ended ${when}. Whenever you're ready, open TALOS to look back.`;
  const subject = opts.kind === "first" ? `${name} ended ${when}` : `Looking back at ${name}`;
  const dates = seasonRange(startsOn, endsOn) ?? "";
  const link = opts.appUrl ? `${opts.appUrl}/tabs/long-term/recap` : null;
  const footer = "You get one of these when a season ends. Turn them off in TALOS > Settings > Weekly email.";

  const text = [name, dates, "", line, "", link ? `Look back: ${link}` : "", "", footer].join("\n");

  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const html = `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0e1116">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="font-size:22px;font-weight:700;color:#c2477f;letter-spacing:.04em">TALOS</div>
<div style="background:#fff;border:1px solid #e1e5ea;border-radius:12px;padding:20px 16px;margin-top:16px">
<div style="font-size:20px;font-weight:700">${esc(name)}</div>
${dates ? `<div style="color:#59616c;font-size:14px;margin-top:4px">${esc(dates)}</div>` : ""}
<p style="font-size:15px;line-height:1.5;margin:16px 0">${esc(line)}</p>
${link ? `<a href="${esc(link)}" style="display:inline-block;background:#c2477f;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:10px 18px;border-radius:10px">Look back</a>` : ""}
</div>
<p style="font-size:12px;color:#59616c;margin-top:16px">You get one of these when a season ends. Turn them off in TALOS &rsaquo; Settings &rsaquo; Weekly email.</p>
</div></body></html>`;
  return { subject, text, html };
}
