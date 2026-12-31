import type { Db } from "../Db";
import { companyApps } from "./companyApps";

export async function appsFor(db: Db, company: string) {
  const { data } = await companyApps(db, company);
  return data ?? [];
}
