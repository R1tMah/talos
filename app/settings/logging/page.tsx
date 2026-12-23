"use client";

import { useState } from "react";
import { FormSheet } from "@/components/FormSheet";
import { SettingsRow } from "@/components/SettingsRow";
import { SettingsScreen } from "@/components/SettingsScreen";
import { useIsOwner } from "@/lib/useIsOwner";
import { settingsApi } from "@/lib/settingsData";

/** Settings > Logging: saved meals shortcut and chat/review context blurb. */
export default function LoggingSettingsPage() {
  const [editing, setEditing] = useState(false);

  const owner = useIsOwner();
  return (
    <SettingsScreen title="Logging" back={owner ? "/settings/advanced" : "/settings"} onBeforeSave={() => setEditing(false)}>
      {({ data, run }) => (
        <>
          <div className="card list">
            <SettingsRow label="Saved meals" value={String(data.savedMeals)} href="/tabs/nutrition/meals" />
            <SettingsRow label="Context blurb" value={data.contextBlurb ? `${data.contextBlurb.length} chars` : "Empty"} onClick={() => setEditing(true)} />
          </div>

          {editing && (
            <FormSheet
              title="Context blurb"
              confirm
              fields={[{ name: "context", label: "Included in the review packet", type: "textarea", trim: false }]}
              initial={{ context: data.contextBlurb }}
              onClose={() => setEditing(false)}
              onSubmit={(v) => run(settingsApi.update({ context_blurb: String(v.context ?? "") }), "Context saved.")}
            />
          )}
        </>
      )}
    </SettingsScreen>
  );
}
