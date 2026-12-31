"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/**
 * Settings > Weekly email > End of season: the on/off switch for the one email sent the morning
 * after the current season's end date (weekly_email.season_end_email, on by default). It holds the
 * season's name, dates and a link back, never what was written in it.
 */
export function SeasonEndEmailSetting() {
  const [on, setOn] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    createClient().from("weekly_email").select("season_end_email").eq("id", 1).maybeSingle()
      .then(({ data, error }) => (error || !data ? setFailed(true) : setOn(data.season_end_email)));
  }, []);

  const toggle = async () => {
    if (on === null) return;
    const next = !on;
    setOn(next);
    const { error } = await createClient().from("weekly_email").update({ season_end_email: next }).eq("id", 1);
    if (error) {
      setOn(!next);
      setFailed(true);
    } else setFailed(false);
  };

  return (
    <section>
      <span className="label group-title">End of season</span>
      <div className="card list">
        <div className="row">
          <span className="row-label">Email me when a season ends</span>
          <button type="button" role="switch" className="switch" aria-checked={on === true} aria-label="End of season email on" disabled={on === null} onClick={() => void toggle()} />
        </div>
      </div>
      <p className="faint" style={{ fontSize: "var(--t-xs)", margin: "var(--s-2) var(--s-4) 0" }}>
        One email the morning after your season&apos;s end date, with its name, dates and a link to look back. Nothing you wrote in it.
        {failed && <span role="alert" style={{ color: "var(--danger)" }}> Couldn&apos;t load or save this switch.</span>}
      </p>
    </section>
  );
}
