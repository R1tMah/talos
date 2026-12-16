import { redirect } from "next/navigation";

export default async function StartPage({ searchParams }: { searchParams: Promise<{ say?: string | string[] }> }) {
  // Older logging links target the former Chat root.
  const { say } = await searchParams;
  const message = Array.isArray(say) ? say[0] : say;
  redirect(message ? `/chat?say=${encodeURIComponent(message)}` : "/tabs");
}
