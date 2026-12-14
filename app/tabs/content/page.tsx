import { redirect } from "next/navigation";

// Retired built-in tab; old links land on Journals.
export default function Page() {
  redirect("/tabs/journals");
}
