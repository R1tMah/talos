"use client";

import { DataTable } from "@/components/DataTable";
import { Disclosure } from "@/components/Disclosure";
import { IconCalendar } from "@/components/Icons";
import { SectionTitle } from "@/components/ui";
import type { ThreadSummary } from "@/lib/callbacksData";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { splitUpcoming } from "@/lib/interviews/splitUpcoming";
import { earlierCycleGroups } from "@/lib/recruiting/cycles/earlierCycleGroups";
import { eventColumns } from "./eventColumns";

/**
 * Upcoming (soonest first) above Past (latest first), each row opening the event. Both hold this
 * recruiting cycle (and undated events); each earlier cycle with events gets a closed fold below,
 * newest first, its rows drawn like Past.
 */
export function EventLists({
  events, threads, zone, today, onAdd, onOpen, onDelete,
}: {
  events: InterviewEvent[];
  threads: Record<string, ThreadSummary>;
  zone: string | null;
  today: string;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  if (!events.length) return <DataTable rows={[]} columns={[]} empty="No events yet." onAdd={onAdd} />;
  const now = new Date();
  const rows = events.map((e) => ({ ...e, id: e.callbackId }));
  const earlier = earlierCycleGroups(rows, (r) => r.date, today);
  const inEarlier = new Set(earlier.flatMap((g) => g.rows.map((r) => r.id)));
  const { upcoming, past } = splitUpcoming(rows.filter((r) => !inEarlier.has(r.id)), now, today);
  const open = (r: { id: string }) => onOpen(r.id);
  const remove = (r: { id: string }) => onDelete(r.id);

  return (
    <>
      {upcoming.length > 0 && (
        <>
          <SectionTitle>Upcoming</SectionTitle>
          <DataTable rows={upcoming} columns={eventColumns(true, threads, zone)} onRowClick={open} onDelete={remove} />
        </>
      )}
      <SectionTitle>Past</SectionTitle>
      <DataTable rows={past} columns={eventColumns(false, threads, zone)} empty={earlier.length ? "Nothing yet this cycle." : "Nothing in the past yet."}
        onRowClick={open} onDelete={remove} />
      {earlier.map(({ cycle, rows: inCycle }) => (
        <Disclosure key={cycle.start} icon={<IconCalendar size={18} />} title={cycle.name} label={`${cycle.name} callbacks`}
          summary={`${inCycle.length} callback${inCycle.length === 1 ? "" : "s"}`}>
          <DataTable rows={splitUpcoming(inCycle, now, today).past} columns={eventColumns(false, threads, zone)} onRowClick={open} onDelete={remove} />
        </Disclosure>
      ))}
    </>
  );
}
