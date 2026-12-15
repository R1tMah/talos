"use client";

import { useState, type FormEvent } from "react";
import { ExportButton } from "@/components/ExportButton";
import { FormSheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader, Segmented, Tag } from "@/components/ui";
import {
  betaCandidatesApi,
  CANDIDATE_STATUSES,
  CANDIDATE_STATUS_LABELS,
  useBetaCandidates,
  type BetaCandidate,
  type BetaCandidateStatus,
} from "@/lib/betaCandidatesData";
import { useIsOwner } from "@/lib/useIsOwner";

type Filter = "all" | BetaCandidateStatus;

const STATUS_BY_LABEL = Object.fromEntries(CANDIDATE_STATUSES.map((s) => [CANDIDATE_STATUS_LABELS[s], s])) as Record<string, BetaCandidateStatus>;
const STATUS_OPTIONS = CANDIDATE_STATUSES.map((s) => CANDIDATE_STATUS_LABELS[s]);
const STATUS_TONE: Record<BetaCandidateStatus, string> = {
  candidate: "",
  invited: "tag-2",
  active: "tag-1",
  passed: "tag-outline",
};

/**
 * Settings > Beta candidates (owner only): track potential beta testers and why they'd be good
 * to try TALOS, with full markdown and CSV export.
 */
export default function BetaCandidatesPage() {
  const owner = useIsOwner();
  const { data, failed, reload } = useBetaCandidates(owner === true);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [notes, setNotes] = useState("");
  const [updates, setUpdates] = useState("");
  const [feedback, setFeedback] = useState("");
  const [status, setStatus] = useState<BetaCandidateStatus>("candidate");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<BetaCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="Beta candidates" back="/settings/app" />
        <EmptyState text="This page is only for the owner." />
      </main>
    );
  }

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setNotice(null);
    const res = await betaCandidatesApi.add({
      name: trimmed,
      contact: contact.trim() || null,
      notes: notes.trim(),
      updates: updates.trim(),
      feedback: feedback.trim(),
      status,
    });
    setBusy(false);
    if (res.status === "saved") {
      setName("");
      setContact("");
      setNotes("");
      setUpdates("");
      setFeedback("");
      setStatus("candidate");
      setNotice({ text: `Added ${trimmed}.`, ok: true });
      await reload();
    } else {
      setNotice({ text: res.status === "failed" ? "Couldn't save candidate." : res.detail, ok: false });
    }
  };

  const rows = data ?? [];
  const shown = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  return (
    <main className="screen">
      <ScreenHeader title="Beta candidates" back="/settings/app" right={<ExportButton tab="beta_candidates" />} />

      <form className="card pad form" onSubmit={add}>
        <label className="field">
          <span className="label">Name</span>
          <input
            className="input"
            placeholder="Alex Chen"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="form-row">
          <label className="field">
            <span className="label">Contact (optional)</span>
            <input
              className="input"
              placeholder="email, phone, or @handle"
              maxLength={200}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="label">Status</span>
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as BetaCandidateStatus)}>
              {CANDIDATE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {CANDIDATE_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="label">Why they&rsquo;d be good for beta</span>
          <textarea
            className="input"
            rows={3}
            maxLength={4000}
            placeholder="What they track, why they'd stick with it, or what feedback they'd give"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="label">Updates (optional)</span>
          <textarea
            className="input"
            rows={2}
            maxLength={4000}
            placeholder="Check-ins, onboarding progress, or version notes"
            value={updates}
            onChange={(e) => setUpdates(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="label">Feedback given (optional)</span>
          <textarea
            className="input"
            rows={2}
            maxLength={4000}
            placeholder="Bugs, friction points, or feature requests they shared"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || !name.trim()}>
          {busy ? "Saving…" : "Add candidate"}
        </button>
      </form>

      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
          {notice.text}
        </p>
      )}

      {data && rows.length > 0 && (
        <Segmented
          scrollable
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `All (${rows.length})` },
            ...CANDIDATE_STATUSES.map((s) => ({
              value: s,
              label: `${CANDIDATE_STATUS_LABELS[s]} (${rows.filter((r) => r.status === s).length})`,
            })),
          ]}
        />
      )}

      {!data ? (
        failed ? <LoadFailed onRetry={reload} /> : <p className="faint">Loading…</p>
      ) : shown.length === 0 ? (
        <EmptyState text={rows.length === 0 ? "No beta candidates yet." : `No ${CANDIDATE_STATUS_LABELS[filter as BetaCandidateStatus].toLowerCase()} candidates.`} />
      ) : (
        <div className="card list">
          {shown.map((c) => (
            <button
              key={c.id}
              type="button"
              className="row"
              style={{ flexDirection: "column", alignItems: "stretch", padding: "var(--s-3) var(--s-4)", gap: "var(--s-1)" }}
              onClick={() => setEditing(c)}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--s-2)" }}>
                <span className="row-label" style={{ fontWeight: 600 }}>
                  {c.name}
                  {c.contact && <span className="faint" style={{ fontWeight: 400 }}> · {c.contact}</span>}
                </span>
                <Tag tone={STATUS_TONE[c.status]}>{CANDIDATE_STATUS_LABELS[c.status]}</Tag>
              </div>
              {c.notes && (
                <span className="muted" style={{ fontSize: "var(--t-sm)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {c.notes}
                </span>
              )}
              {c.updates && (
                <div style={{ display: "grid", gap: "2px", marginTop: "var(--s-1)" }}>
                  <span className="label">Updates</span>
                  <span className="muted" style={{ fontSize: "var(--t-sm)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    {c.updates}
                  </span>
                </div>
              )}
              {c.feedback && (
                <div style={{ display: "grid", gap: "2px", marginTop: "var(--s-1)" }}>
                  <span className="label">Feedback</span>
                  <span className="muted" style={{ fontSize: "var(--t-sm)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    {c.feedback}
                  </span>
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {editing && (
        <FormSheet
          title={editing.name}
          confirm
          fields={[
            { name: "name", label: "Name", full: true },
            { name: "contact", label: "Contact" },
            { name: "status", label: "Status", type: "select", options: STATUS_OPTIONS },
            { name: "notes", label: "Why they'd be good for beta", type: "textarea" },
            { name: "updates", label: "Updates", type: "textarea", placeholder: "Check-ins, onboarding progress, or version notes" },
            { name: "feedback", label: "Feedback given", type: "textarea", placeholder: "Bugs, friction points, or feature requests they shared" },
          ]}
          initial={{
            name: editing.name,
            contact: editing.contact ?? "",
            status: CANDIDATE_STATUS_LABELS[editing.status],
            notes: editing.notes,
            updates: editing.updates,
            feedback: editing.feedback,
          }}
          validate={(v) => {
            const n = String(v.name ?? "").trim();
            if (!n || n.length > 120) return "Enter a name (1 to 120 characters).";
            if (String(v.contact ?? "").trim().length > 200) return "Contact must be 200 characters or fewer.";
            if (String(v.notes ?? "").trim().length > 4000) return "Notes must be 4,000 characters or fewer.";
            if (String(v.updates ?? "").trim().length > 4000) return "Updates must be 4,000 characters or fewer.";
            if (String(v.feedback ?? "").trim().length > 4000) return "Feedback must be 4,000 characters or fewer.";
            return null;
          }}
          onClose={() => setEditing(null)}
          onDelete={async () => {
            const res = await betaCandidatesApi.remove(editing.id);
            setEditing(null);
            if (res.status === "saved") {
              setNotice({ text: `Removed ${editing.name}.`, ok: true });
              await reload();
            } else {
              setNotice({ text: res.status === "failed" ? "Couldn't remove candidate." : res.detail, ok: false });
            }
          }}
          onSubmit={async (v) => {
            const nextName = String(v.name ?? "").trim();
            const res = await betaCandidatesApi.update(editing.id, {
              name: nextName,
              contact: String(v.contact ?? "").trim() || null,
              notes: String(v.notes ?? "").trim(),
              updates: String(v.updates ?? "").trim(),
              feedback: String(v.feedback ?? "").trim(),
              status: STATUS_BY_LABEL[String(v.status)] ?? "candidate",
            });
            setEditing(null);
            if (res.status === "saved") {
              setNotice({ text: `Updated ${nextName}.`, ok: true });
              await reload();
            } else {
              setNotice({ text: res.status === "failed" ? "Couldn't save changes." : res.detail, ok: false });
            }
          }}
        />
      )}
    </main>
  );
}
