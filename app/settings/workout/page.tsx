"use client";

import { useState } from "react";
import { FormSheet, Sheet } from "@/components/FormSheet";
import { SettingsRow } from "@/components/SettingsRow";
import { SettingsScreen } from "@/components/SettingsScreen";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { FLAGS } from "@/lib/flags";
import { settingsApi } from "@/lib/settingsData";

const isInt = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Settings > Workout: rest timer and workout plans (when FLAGS.workout is enabled). */
export default function WorkoutSettingsPage() {
  const [edit, setEdit] = useState<"rest" | "plans" | null>(null);

  if (!FLAGS.workout) {
    return (
      <main className="screen">
        <ScreenHeader title="Workout" back="/settings" />
        <EmptyState text="Workouts are turned off." />
      </main>
    );
  }

  return (
    <SettingsScreen title="Workout" onBeforeSave={() => setEdit(null)}>
      {({ data, run }) => (
        <>
          <div className="card list">
            <SettingsRow label="Rest time" value={`${data.restSeconds} s`} onClick={() => setEdit("rest")} />
            <SettingsRow label="Plans" value={data.plans.map((p) => p.name).join(", ")} onClick={() => setEdit("plans")} />
          </div>

          {edit === "rest" && (
            <FormSheet
              title="Rest time"
              confirm
              fields={[{ name: "rest", label: "Seconds", type: "number", full: true }]}
              initial={{ rest: data.restSeconds }}
              validate={(v) => (!isInt(v.rest, 10, 900) ? "Rest must be 10 to 900 seconds." : null)}
              onClose={() => setEdit(null)}
              onSubmit={(v) => run(settingsApi.update({ rest_seconds: v.rest as number }), "Rest time saved.")}
            />
          )}
          {edit === "plans" && (
            <Sheet title="Plans" onClose={() => setEdit(null)}>
              <div className="card list">
                {data.plans.map((p) => (
                  <div key={p.name} className="row" style={{ flexDirection: "column", alignItems: "flex-start", padding: "var(--s-3) var(--s-4)" }}>
                    <span className="row-label">{p.name}</span>
                    <span className="cell-sub" style={{ whiteSpace: "normal" }}>
                      {p.exercises.join(", ") || "No exercises"}
                    </span>
                  </div>
                ))}
              </div>
            </Sheet>
          )}
        </>
      )}
    </SettingsScreen>
  );
}
