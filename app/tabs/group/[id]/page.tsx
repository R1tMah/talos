import { GroupPage } from "./GroupPage";

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  return <GroupPage id={id} initial={typeof tab === "string" ? tab : null} />;
}
