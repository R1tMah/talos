"use client";

import { ScreenHeader } from "@/components/ui";
import { useIsOwner } from "@/lib/useIsOwner";

export function AdvancedSettingsHeader({ title }: { title: string }) {
  const owner = useIsOwner();
  return <ScreenHeader title={title} back={owner ? "/settings/advanced" : "/settings"} />;
}
