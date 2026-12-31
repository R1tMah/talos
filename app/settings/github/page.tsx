import { redirect } from "next/navigation";

/** GitHub was a Settings screen before it was a tab. */
export default function Page() {
  redirect("/tabs/github");
}
