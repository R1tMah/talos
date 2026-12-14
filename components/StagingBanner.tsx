import { IS_STAGING } from "@/lib/isStaging";

/** A thin strip under the status bar. The layout's html.staging class makes room for it. */
export function StagingBanner() {
  if (!IS_STAGING) return null;
  return (
    <div className="staging-banner" role="note">
      STAGING · prod data
    </div>
  );
}
