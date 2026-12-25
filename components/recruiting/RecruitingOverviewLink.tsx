"use client";

import Link from "next/link";
import { useContext } from "react";
import { GroupHostContext } from "@/lib/GroupHostContext";

/** Applications' way to the Recruiting overview. Inside a group the switch already offers Overview, so it isn't shown there. */
export function RecruitingOverviewLink() {
  if (useContext(GroupHostContext)) return null;
  return <Link href="/tabs/recruiting" className="btn btn-sm">Recruiting overview</Link>;
}
