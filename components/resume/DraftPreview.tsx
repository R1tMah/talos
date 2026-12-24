"use client";

import { downloadText } from "@/lib/downloadText";
import { draftFileName } from "@/lib/draftFileName";
import { draftTex } from "@/lib/draftTex";
import { previewBlocks } from "@/lib/previewBlocks";
import { toPlainText, type Selection } from "@/lib/resumeTex/index";
import b from "./builder.module.css";
import r from "./resume.module.css";

/**
 * The draft as a résumé reads, without the header (contact details live in the LaTeX only):
 * sections, entry headings and bullets, as plain text, never HTML from the draft. Download .txt
 * saves exactly this text; Download .tex the file Copy LaTeX copies. No PDF is made here.
 */
export function DraftPreview({ template, selection, company, texReady }: {
  template: { name: string; preambleTex: string; headerTex: string; skillsOpenTex: string; sectionOrder: string[] };
  selection: Selection;
  company: string | null;
  /** False when Copy LaTeX is off (no preamble, or something blocks it): no .tex then either. */
  texReady: boolean;
}) {
  const blocks = previewBlocks(template, selection);
  return (
    <div className={r.section}>
      <div className={b.actions}>
        <button type="button" className="btn btn-sm" onClick={() => downloadText(draftFileName(company, template.name, "txt"), toPlainText(template, selection), "text/plain;charset=utf-8")}>
          Download .txt
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={!texReady}
          onClick={() => downloadText(draftFileName(company, template.name, "tex"), draftTex(template, selection), "application/x-tex;charset=utf-8")}
        >
          Download .tex
        </button>
      </div>
      {blocks.length === 0 ? (
        <p className={r.note}>Nothing on this resume yet.</p>
      ) : (
        <article className={b.paper} aria-label="Preview">
          {blocks.map((s, i) => (
            <section key={i}>
              <h3 className={b.paperHeading}>{s.heading}</h3>
              {s.entries.map((e, j) => {
                const head = e.lines.filter((l) => !l.bullet);
                const bullets = e.lines.filter((l) => l.bullet);
                return (
                  <div key={j} className={b.paperEntry}>
                    {head.map((l, k) => (
                      <p key={k} className={k === 0 ? b.paperTitle : b.paperLine}>
                        {l.text}
                      </p>
                    ))}
                    {bullets.length > 0 && (
                      <ul className={b.paperBullets}>
                        {bullets.map((l, k) => (
                          <li key={k}>{l.text}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </article>
      )}
      <p className={r.note} style={{ margin: 0 }}>
        A reading view of the text. The real layout comes from the LaTeX (Copy LaTeX, then Overleaf).
      </p>
    </div>
  );
}
