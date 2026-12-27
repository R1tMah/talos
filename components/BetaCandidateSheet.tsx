"use client";

import { FormSheet, type Field, type Values } from "@/components/FormSheet";
import {
  betaCandidatesApi,
  CANDIDATE_STATUSES,
  CANDIDATE_STATUS_LABELS,
  type BetaCandidate,
  type BetaCandidateStatus,
} from "@/lib/betaCandidatesData";

const STATUS_BY_LABEL = Object.fromEntries(CANDIDATE_STATUSES.map((s) => [CANDIDATE_STATUS_LABELS[s], s])) as Record<string, BetaCandidateStatus>;

const text = (v: Values, k: string) => String(v[k] ?? "").trim();

function validate(v: Values) {
  const name = text(v, "name");
  if (!name || name.length > 120) return "Enter a name (1 to 120 characters).";
  if (text(v, "contact").length > 200) return "Contact must be 200 characters or fewer.";
  const email = text(v, "account");
  if (email && (!/^[^@\s]+@[^@\s]+$/.test(email) || email.length > 320)) return "Enter the email they sign in with.";
  if (text(v, "notes").length > 4000) return "Notes must be 4,000 characters or fewer.";
  return null;
}

/**
 * Edits or deletes a beta candidate, or (given `newFor`, from a person's "Add notes") adds one
 * for an invite or account that has none, so notes and a timeline have somewhere to live. The
 * account email links them to their invite and TALOS account, by the email they sign in with.
 */
export function BetaCandidateSheet({
  candidate, newFor, onClose, onDone,
}: {
  candidate?: BetaCandidate;
  /** Adding: the email to link, and the status their invite or account already shows. */
  newFor?: { email: string; status: BetaCandidateStatus };
  onClose: () => void;
  /** After a write: what to tell the owner, and whether they were removed. */
  onDone: (notice: { text: string; ok: boolean }, removed?: boolean) => void;
}) {
  const fields: Field[] = [
    { name: "name", label: "Name", full: true, placeholder: "Alex Chen" },
    { name: "contact", label: "Contact", placeholder: "email, phone, or @handle" },
    { name: "account", label: "Account email", placeholder: "the email they sign in with" },
    ...(candidate ? [] : [{ name: "status", label: "Status", type: "select", options: CANDIDATE_STATUSES.map((s) => CANDIDATE_STATUS_LABELS[s]) } as Field]),
    { name: "notes", label: "Why they'd be good for beta", type: "textarea", placeholder: "What they track, why they'd stick with it, or what feedback they'd give" },
  ];

  const failed = (what: string, res: { status: string; detail?: string }) => ({ text: res.status === "failed" || !res.detail ? `Couldn't ${what}.` : res.detail, ok: false });

  const submit = async (v: Values) => {
    const input = { name: text(v, "name"), contact: text(v, "contact") || null, notes: text(v, "notes") };
    const email = text(v, "account").toLowerCase();
    if (!candidate) {
      const res = await betaCandidatesApi.add({ ...input, status: STATUS_BY_LABEL[String(v.status)] ?? newFor?.status ?? "candidate" });
      if (res.status !== "saved") return onDone(failed("add them", res));
      if (email && res.id) {
        const linked = await betaCandidatesApi.setAccount(res.id, email);
        if (linked.status !== "saved") return onDone(failed(`link ${email}`, linked));
      }
      return onDone({ text: `Added ${input.name}.`, ok: true });
    }
    const res = await betaCandidatesApi.update(candidate.id, { ...input, status: candidate.status });
    if (res.status !== "saved") return onDone(failed("save changes", res));
    if (email !== (candidate.accountEmail ?? "")) {
      const linked = await betaCandidatesApi.setAccount(candidate.id, email);
      if (linked.status !== "saved") return onDone(failed(email ? `link ${email}` : "unlink the account", linked));
    }
    onDone({ text: `Saved ${input.name}.`, ok: true });
  };

  return (
    <FormSheet
      title={candidate ? candidate.name : "Add notes"}
      submitLabel={candidate ? "Save" : "Add"}
      confirm={!!candidate}
      fields={fields}
      initial={{
        name: candidate?.name ?? "",
        contact: candidate?.contact ?? "",
        account: candidate?.accountEmail ?? newFor?.email ?? "",
        status: CANDIDATE_STATUS_LABELS[newFor?.status ?? "candidate"],
        notes: candidate?.notes ?? "",
      }}
      validate={validate}
      onClose={onClose}
      onDelete={
        candidate
          ? async () => {
              const res = await betaCandidatesApi.remove(candidate.id);
              onDone(res.status === "saved" ? { text: `Removed ${candidate.name}.`, ok: true } : failed("remove them", res), res.status === "saved");
            }
          : undefined
      }
      onSubmit={submit}
    />
  );
}
