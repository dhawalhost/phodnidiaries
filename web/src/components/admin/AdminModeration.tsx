import { useState } from "react";
import { expireEdit, moderateSubmission, resolveEdit, resolveReport } from "../../lib/api";
import { tx } from "../../lib/i18n";
import type { EditSuggestion, Lang, ReportItem, Submission } from "../../lib/types";

export function AdminModerationTab({
  lang,
  submissions,
  edits,
  reports,
  modName,
  onReload,
  notify,
}: {
  lang: Lang;
  submissions: Submission[];
  edits: EditSuggestion[];
  reports: ReportItem[];
  modName: string;
  onReload: () => Promise<void>;
  notify: (msg: string, kind?: "ok" | "err") => void;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decideSub(id: string, action: "publish" | "needs_changes" | "reject") {
    setBusyId(id);
    try {
      await moderateSubmission(id, { action, note: notes[id] ?? "", modName });
      notify(`Submission marked ${action}.`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Action failed", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function decideEdit(id: string, action: "approve" | "reject") {
    setBusyId(id);
    try {
      await resolveEdit(id, { action, resolverName: modName, note: notes[id] ?? "" });
      notify(`Edit suggestion ${action}d.`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Action failed", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function forceExpire(id: string) {
    setBusyId(id);
    try {
      await expireEdit(id);
      notify("Escalated edit past 14-day window.");
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Escalation failed", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function decideReport(id: string, action: "dismiss" | "hide") {
    setBusyId(id);
    try {
      await resolveReport(id, action);
      notify(action === "hide" ? "Recipe hidden pending fix." : "Report dismissed.");
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Action failed", "err");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-8">
      <div className="border-b border-line pb-4">
        <h2 className="font-display text-2xl text-ink">Moderation Queue</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Review pending recipes, escalated edit suggestions (14-day rule), and open community reports.
        </p>
      </div>

      {/* Submissions */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Submissions in review ({submissions.length})
        </h3>
        {submissions.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-paper/70 px-5 py-6 text-sm text-ink-soft">
            No pending recipe submissions.
          </p>
        ) : (
          submissions.map((sub) => (
            <div key={sub.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display text-xl text-ink">{tx(lang, sub.recipe.title)}</p>
                <span className="font-mono-num text-xs text-ink-soft">by {sub.authorName}</span>
              </div>
              {sub.safetyWarnings?.length > 0 && (
                <div className="rounded-xl border border-chilli/30 bg-chilli-soft px-3.5 py-2.5 text-xs text-chilli">
                  Safety flags: {sub.safetyWarnings.map((w) => tx(lang, w.message)).join(" · ")}
                </div>
              )}
              <input
                type="text"
                value={notes[sub.id] ?? ""}
                onChange={(e) => setNotes((p) => ({ ...p, [sub.id]: e.target.value }))}
                placeholder="Optional review note for contributor..."
                className="h-9 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === sub.id}
                  onClick={() => void decideSub(sub.id, "publish")}
                  className="rounded-full bg-leaf px-4 py-1.5 text-xs font-semibold text-paper disabled:opacity-50"
                >
                  Publish
                </button>
                <button
                  type="button"
                  disabled={busyId === sub.id}
                  onClick={() => void decideSub(sub.id, "needs_changes")}
                  className="rounded-full border border-turmeric bg-turmeric-soft px-4 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
                >
                  Needs changes
                </button>
                <button
                  type="button"
                  disabled={busyId === sub.id}
                  onClick={() => void decideSub(sub.id, "reject")}
                  className="rounded-full border border-chilli/40 bg-chilli-soft px-4 py-1.5 text-xs font-semibold text-chilli disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Edits */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Edit suggestions ({edits.length})
        </h3>
        {edits.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-paper/70 px-5 py-6 text-sm text-ink-soft">
            No pending or escalated edit suggestions.
          </p>
        ) : (
          edits.map((ed) => (
            <div key={ed.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-ink">
                  {tx(lang, ed.recipeTitle)} <span className="text-xs font-normal text-ink-soft">({ed.status})</span>
                </p>
                <span className="font-mono-num text-xs text-ink-soft">
                  {ed.proposerName} → {ed.ownerName}
                </span>
              </div>
              <p className="text-sm text-ink-soft">Reason: {ed.reason}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === ed.id}
                  onClick={() => void decideEdit(ed.id, "approve")}
                  className="rounded-full bg-leaf px-4 py-1.5 text-xs font-semibold text-paper disabled:opacity-50"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busyId === ed.id}
                  onClick={() => void decideEdit(ed.id, "reject")}
                  className="rounded-full border border-chilli/40 bg-chilli-soft px-4 py-1.5 text-xs font-semibold text-chilli disabled:opacity-50"
                >
                  Reject
                </button>
                {ed.status === "pending" && (
                  <button
                    type="button"
                    disabled={busyId === ed.id}
                    onClick={() => void forceExpire(ed.id)}
                    className="rounded-full border border-line-strong bg-cream px-4 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
                  >
                    Simulate 14-day expire
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Reports */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Open reports ({reports.length})
        </h3>
        {reports.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-paper/70 px-5 py-6 text-sm text-ink-soft">
            No open reports.
          </p>
        ) : (
          reports.map((rep) => (
            <div key={rep.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-ink">
                  {tx(lang, rep.recipeTitle)}{" "}
                  <span className="ml-2 rounded-full bg-chilli-soft px-2 py-0.5 text-xs text-chilli">{rep.reason}</span>
                </p>
                <span className="font-mono-num text-xs text-ink-soft">reported by {rep.reporterName}</span>
              </div>
              {rep.details && <p className="text-sm text-ink-soft">{rep.details}</p>}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === rep.id}
                  onClick={() => void decideReport(rep.id, "dismiss")}
                  className="rounded-full border border-line-strong bg-paper px-4 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  disabled={busyId === rep.id}
                  onClick={() => void decideReport(rep.id, "hide")}
                  className="rounded-full bg-chilli px-4 py-1.5 text-xs font-semibold text-paper disabled:opacity-50"
                >
                  Hide recipe
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
