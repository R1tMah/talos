import { NewDebriefEditor } from "@/components/interviews/NewDebriefEditor";

// A static segment, so it's matched before /tabs/callbacks/[id].
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const record = one("job");
  // Only an in-app path: never send the user off-site after saving.
  const from = /^\/(?![/\\])/.test(one("from")) ? one("from") : "/tabs/callbacks";
  return <NewDebriefEditor job={record ? { record, org: one("org") } : null} from={from} />;
}
