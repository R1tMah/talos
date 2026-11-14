"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { fmtDay } from "@/lib/date";
import { countLine, splitSnippet } from "@/lib/resume";
import { resumeApi, type SearchResult } from "@/lib/resumeData";
import s from "./resume.module.css";

/** A snippet with its hits highlighted. Every part is rendered as text, never as HTML. */
export function Snippet({ text }: { text: string }) {
  return (
    <p className={s.snippet}>
      {splitSnippet(text).map((p, i) =>
        p.hit ? (
          <mark key={i} className={s.mark}>
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}

/**
 * Keyword search over saved job descriptions: company, role, date and the matching
 * snippet, plus "n of m applications mention …". Nothing is summarized or ranked; the
 * newest come first.
 */
export function JdSearch({ refresh }: { refresh?: unknown }) {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ q: string; out: SearchResult } | null>(null);
  const seq = useRef(0);

  // Searches 300 ms after typing stops; only the latest answer is shown. `refresh` changes
  // whenever the Applications list reloads (a write, an Undo), so results never go stale.
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResult(null);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const out = await resumeApi.search(term);
      if (n === seq.current) setResult({ q: term, out });
    }, 300);
    return () => clearTimeout(t);
  }, [q, refresh]);

  return (
    <section className={s.section} aria-label="Search job descriptions">
      <input
        className="input"
        type="search"
        placeholder="Search job descriptions"
        aria-label="Search job descriptions"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {result && q.trim() && (
        result.out.status === "failed" ? (
          <p className={s.error} role="alert">
            Search failed.
          </p>
        ) : (
          <>
            <p className={s.note} role="status">
              {countLine(result.out.matches, result.out.total, result.q)}
              {result.out.matches > result.out.hits.length && ` · newest ${result.out.hits.length} shown`}
            </p>
            {result.out.hits.length > 0 && (
              <div className="card">
                {result.out.hits.map((h) => (
                  <Link key={h.applicationId} href={`/tabs/applications/${h.applicationId}`} className={s.hit}>
                    <div className={s.hitHead}>
                      <span>
                        <span className="cell-main">{h.company}</span> <span className="cell-sub">{h.position}</span>
                      </span>
                      <span className="faint num">{h.date ? fmtDay(h.date) : ""}</span>
                    </div>
                    <Snippet text={h.snippet} />
                  </Link>
                ))}
              </div>
            )}
          </>
        )
      )}
    </section>
  );
}
