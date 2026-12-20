import { redirect } from "next/navigation";

// Old links (the setup checklist, Settings' suggestion card and the day-2/3 banner) pointed here.
export default function ConnectorPage() {
  redirect("/settings/integrations/claude");
}
