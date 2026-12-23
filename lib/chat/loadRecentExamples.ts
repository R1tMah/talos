import type { ChatTab } from "@/lib/tabs";
import type { createClient } from "@/utils/supabase/client";

export async function loadRecentExamples(
  db: ReturnType<typeof createClient>,
  { weight, applications, leetcode, experiences, spending, nutrition, personal, aiOff }: {
    weight: boolean;
    applications: boolean;
    leetcode: boolean;
    experiences: boolean;
    spending: boolean;
    nutrition: boolean;
    personal: boolean;
    aiOff: boolean;
  },
) {
  const [weighIn, application, problem, recommendation, spend, food, personalNote, journals] = await Promise.all([
    weight ? db.from("weights").select("weight_lb").is("deleted_at", null).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle() : null,
    !aiOff && applications ? db.from("applications").select("company").is("deleted_at", null).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle() : null,
    !aiOff && leetcode ? db.from("leetcode_log").select("title, minutes, result").is("deleted_at", null).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle() : null,
    !aiOff && experiences ? db.from("life_experiences").select("title, category").is("deleted_at", null).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle() : null,
    !aiOff && spending ? db.from("spending").select("amount, what").is("deleted_at", null).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle() : null,
    !aiOff && nutrition ? db.from("food_log").select("description, calories, protein_g, is_estimate").is("deleted_at", null).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle() : null,
    personal ? db.from("notes").select("created_at").eq("kind", "personal").is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle() : null,
    db.from("journals").select("name, notes(created_at)").is("deleted_at", null)
      .eq("notes.kind", "custom").is("notes.deleted_at", null)
      .order("created_at", { ascending: false, referencedTable: "notes" }).limit(1, { referencedTable: "notes" })
      .order("position").order("id")
      .overrideTypes<{ name: string; notes: { created_at: string }[] }[], { merge: false }>(),
  ]);

  const messages: Partial<Record<ChatTab, string>> = {};
  if (weighIn?.data) messages.weight = String(weighIn.data.weight_lb);
  if (application?.data?.company.trim()) messages.applications = `applied to ${application.data.company.trim()}`;
  if (problem?.data?.title.trim()) {
    const { title, minutes, result } = problem.data;
    messages.leetcode = ["leetcode:", title.trim(), minutes === null ? "" : `${minutes} min`, result].filter(Boolean).join(" ");
  }
  if (recommendation?.data?.title.trim()) {
    messages.experiences = `add ${recommendation.data.title.trim()} to ${recommendation.data.category}`;
  }
  if (spend?.data?.what.trim()) messages.spending = `$${spend.data.amount.toFixed(2)} ${spend.data.what.trim()}`;
  if (food?.data?.description.trim()) {
    const { description, calories, protein_g, is_estimate } = food.data;
    messages.nutrition = is_estimate ? description.trim() : `${description.trim()} ${calories} cal ${protein_g}g protein`;
  }

  const customJournals = (journals.data ?? [])
    .map((journal) => ({ name: journal.name, lastUsed: journal.notes[0]?.created_at }))
    .sort((a, b) => Date.parse(b.lastUsed ?? "1970-01-01") - Date.parse(a.lastUsed ?? "1970-01-01"));

  return { messages, customJournals, personalLastUsed: personalNote?.data?.created_at };
}
