"use client";

import { useState } from "react";
import { FeatureSwitches } from "@/components/FeatureSwitches";
import { FormSheet } from "@/components/FormSheet";
import { SettingsRow } from "@/components/SettingsRow";
import { SettingsScreen } from "@/components/SettingsScreen";
import { useIsOwner } from "@/lib/useIsOwner";
import { settingsApi } from "@/lib/settingsData";

/** Settings > Features: Portfolio and Custom tools (owner), and Chess.com username. Google and Plaid are in Integrations. */
export default function FeaturesSettingsPage() {
  const [editing, setEditing] = useState(false);

  const owner = useIsOwner();
  return (
    <SettingsScreen title="Features" back={owner ? "/settings/advanced" : "/settings"} onBeforeSave={() => setEditing(false)}>
      {({ data, run }) => (
        <>
          <div className="card list">
            <FeatureSwitches only={["portfolio", "custom_tools"]} />
            <SettingsRow label="Chess.com username" value={data.chessUsername || "Off"} onClick={() => setEditing(true)} />
          </div>

          {editing && (
            <FormSheet
              title="Chess.com username"
              confirm
              fields={[{ name: "chess", label: "Your games show on the Chess tab. Empty turns chess off.", full: true }]}
              initial={{ chess: data.chessUsername }}
              validate={(v) => {
                const u = String(v.chess ?? "").trim();
                return u && !/^[A-Za-z0-9_-]{3,25}$/.test(u) ? "A chess.com username is 3 to 25 letters, digits, _ or -." : null;
              }}
              onClose={() => setEditing(false)}
              onSubmit={(v) => run(settingsApi.update({ chess_username: String(v.chess ?? "").trim() }), "Chess username saved.")}
            />
          )}
        </>
      )}
    </SettingsScreen>
  );
}
