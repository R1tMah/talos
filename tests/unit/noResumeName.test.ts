// TALOS no longer records which resume (by name) went with an application. The column and the
// SQL functions' p_resume_name stay for prod's running code; nothing asks for or shows it.
// Updates carrying the old value through are tested where they're made (jobFlow, jobStageActions,
// agent, connectorSlice3).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODEL_TOOLS } from "@/lib/agent/tools";
import { interviewTools } from "@/lib/connector/interview";
import { recruitingTools } from "@/lib/connector/recruiting";

const read = (f: string) => readFileSync(f, "utf8");

describe("the resume name is no longer asked for or shown", () => {
  it("no chat or connector tool takes one", () => {
    const schemas = [...MODEL_TOOLS.map((t) => t.input_schema), ...[...recruitingTools, ...interviewTools].map((t) => t.inputSchema)];
    expect(JSON.stringify(schemas)).not.toMatch(/resume_name/);
    expect(JSON.stringify([...recruitingTools, ...interviewTools].map((t) => t.description))).not.toMatch(/resume_name|resume name/i);
  });

  it("Mark applied, Edit details and the job page header have no Resume field or line", () => {
    for (const f of ["components/MarkAppliedSheet.tsx", "components/resume/JobDetailsSheet.tsx"]) expect(read(f)).not.toMatch(/name: "resume"/);
    expect(read("components/resume/JobHeader.tsx")).not.toMatch(/Resume:/);
  });
});
