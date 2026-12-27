import type { Metadata } from "next";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { ownerDb } from "@/lib/access/ownerDb";
import { RecurringRemindersScreen } from "@/components/RecurringReminders";

export const metadata: Metadata = { title: "Recurring Reminders · TALOS" };

export default async function Page() {
  if ((await ownerDb()) instanceof NextResponse) redirect("/tabs");
  return <RecurringRemindersScreen />;
}
