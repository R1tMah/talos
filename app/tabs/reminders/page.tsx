import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { ownerDb } from "@/lib/access/ownerDb";
import { LongTermRemindersScreen } from "@/components/LongTermReminders";

/** Long-Term Reminders: its own page, reached from its card on Tabs (under "Once in a while" for the owner). */
export default async function Page() {
  if ((await ownerDb()) instanceof NextResponse) redirect("/tabs");
  return <LongTermRemindersScreen />;
}
