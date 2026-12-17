import Link from "next/link";
import { IconChevron } from "@/components/Icons";
import { ScreenHeader } from "@/components/ui";
import { resumeHref } from "@/lib/resumeTab";

/**
 * Settings > Resumes: everything about resumes lives in the four Resume trackers now (the base
 * resume, the bank, templates, the prompt wording and the files). This only points there.
 */
export default function ResumeSettingsPage() {
  return (
    <main className="screen">
      <ScreenHeader title="Resumes" back="/settings/applications" />
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        Your base resumes, the bullet bank, templates, the Copy as prompt wording and resume files are all in the Resume trackers on Home.
      </p>
      <div className="card list">
        <Link className="row" href={resumeHref("base")}>
          <span className="row-label">Base resume</span>
          <IconChevron />
        </Link>
        <Link className="row" href={resumeHref("bank")}>
          <span className="row-label">Bullet bank</span>
          <IconChevron />
        </Link>
        <Link className="row" href={resumeHref("templates")}>
          <span className="row-label">Templates</span>
          <span className="row-value">Preamble, header, sections</span>
          <IconChevron />
        </Link>
        <Link className="row" href={resumeHref("files")}>
          <span className="row-label">Files &amp; prompt</span>
          <span className="row-value">Prompt wording, base text, PDFs</span>
          <IconChevron />
        </Link>
      </div>
    </main>
  );
}
