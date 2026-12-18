import type { WriteResult } from "@/lib/seasonsData";

/** The season writes the onboarding season form makes: seasonsApi for real, memory in the preview. */
export interface SeasonWrites {
  add(name: string, plan: string, startsOn: string | null, endsOn: string | null): Promise<WriteResult>;
  update(id: string, name: string, plan: string): Promise<WriteResult>;
  setDates(id: string, startsOn: string | null, endsOn: string | null): Promise<WriteResult>;
}
