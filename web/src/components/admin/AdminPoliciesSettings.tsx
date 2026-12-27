import { useState } from "react";
import { saveAdminPolicy, saveAdminSettings } from "../../lib/api";
import type { AdminAuditLog, AdminSettings, PolicyDocument, PolicyKind, PolicySection } from "../../lib/types";

export function AdminPoliciesTab({
  policies,
  onReload,
  notify,
}: {
  policies: PolicyDocument[];
  onReload: () => Promise<void>;
  notify: (msg: string, kind?: "ok" | "err") => void;
}) {
  const [selected, setSelected] = useState<PolicyKind>("privacy");
  const [editLang, setEditLang] = useState<"en" | "hi">("en");
  const [drafts, setDrafts] = useState<Record<string, PolicyDocument>>({});
  const [saving, setSaving] = useState(false);

  const baseDoc = policies.find((p) => p.kind === selected);
  const doc = drafts[selected] ?? baseDoc;

  function patch(fn: (d: PolicyDocument) => PolicyDocument) {
    if (!doc) return;
    setDrafts((p) => ({ ...p, [selected]: fn(structuredClone(doc)) }));
  }

  function updateSection(idx: number, next: PolicySection) {
    patch((d) => {
      const list = editLang === "en" ? d.sectionsEn : d.sectionsHi;
      list[idx] = next;
      return d;
    });
  }

  function addSection() {
    patch((d) => {
      const list = editLang === "en" ? d.sectionsEn : d.sectionsHi;
      list.push({ heading: "New section", body: [""] });
      return d;
    });
  }

  function removeSection(idx: number) {
    patch((d) => {
      const list = editLang === "en" ? d.sectionsEn : d.sectionsHi;
      list.splice(idx, 1);
      return d;
    });
  }

  async function save() {
    if (!doc) return;
    setSaving(true);
    try {
      const saved = await saveAdminPolicy(doc);
      setDrafts((p) => {
        const next = { ...p };
        delete next[selected];
        return next;
      });
      notify(`Saved ${saved.kind} policy (v${saved.version}).`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not save policy", "err");
    } finally {
      setSaving(false);
    }
  }

  if (!doc) {
    return <p className="text-sm text-ink-soft">Loading policy documents...</p>;
  }

  const sections = editLang === "en" ? doc.sectionsEn : doc.sectionsHi;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <h2 className="font-display text-2xl text-ink">Policy Documents</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Edit bilingual Privacy, Terms, and Community Guidelines live. Every save bumps the version number.
          </p>
        </div>
        <div className="flex gap-2">
          {(["privacy", "terms", "guidelines"] as PolicyKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setSelected(k)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize ${
                selected === k ? "border-ink bg-ink text-paper" : "border-line-strong bg-paper text-ink-soft hover:text-ink"
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 rounded-full border border-line bg-cream p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setEditLang("en")}
              className={`rounded-full px-3.5 py-1 ${editLang === "en" ? "bg-paper text-ink shadow-sm" : "text-ink-soft"}`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setEditLang("hi")}
              className={`rounded-full px-3.5 py-1 ${editLang === "hi" ? "bg-paper text-ink shadow-sm" : "text-ink-soft"}`}
            >
              हिंदी
            </button>
          </div>
          <span className="font-mono-num text-xs text-ink-soft">
            v{doc.version} · last updated by {doc.updatedByName}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-ink-soft">
            Eyebrow ({editLang.toUpperCase()})
            <input
              type="text"
              value={doc.eyebrow[editLang]}
              onChange={(e) =>
                patch((d) => {
                  d.eyebrow[editLang] = e.target.value;
                  return d;
                })
              }
              className="mt-1 h-9 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm font-normal text-ink"
            />
          </label>
          <label className="text-xs font-semibold text-ink-soft">
            Title ({editLang.toUpperCase()})
            <input
              type="text"
              value={doc.title[editLang]}
              onChange={(e) =>
                patch((d) => {
                  d.title[editLang] = e.target.value;
                  return d;
                })
              }
              className="mt-1 h-9 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm font-normal text-ink"
            />
          </label>
        </div>

        <div className="space-y-4">
          {sections.map((sec, idx) => (
            <div key={idx} className="rounded-xl border border-line bg-cream/60 p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={sec.heading}
                  onChange={(e) => updateSection(idx, { ...sec, heading: e.target.value })}
                  className="h-9 flex-1 rounded-lg border border-line-strong bg-paper px-3 text-sm font-semibold text-ink"
                />
                <button
                  type="button"
                  onClick={() => removeSection(idx)}
                  className="rounded-full border border-chilli/40 bg-chilli-soft px-3 py-1 text-xs font-semibold text-chilli"
                >
                  Remove
                </button>
              </div>
              <textarea
                rows={4}
                value={sec.body.join("\n\n")}
                onChange={(e) =>
                  updateSection(idx, {
                    ...sec,
                    body: e.target.value.split(/\n{2,}/),
                  })
                }
                placeholder="Separate paragraphs with a blank line."
                className="w-full rounded-lg border border-line-strong bg-paper p-3 text-sm text-ink leading-relaxed"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={addSection}
            className="h-10 rounded-full border border-line-strong bg-cream px-4 text-xs font-semibold text-ink hover:border-ink"
          >
            Add section
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="press-tactile h-10 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-chilli disabled:opacity-50"
          >
            {saving ? "Publishing..." : `Publish ${selected} policy`}
          </button>
        </div>
      </div>
    </section>
  );
}

export function AdminSettingsTab({
  settings,
  onSettingsSaved,
  auditLogs,
  notify,
}: {
  settings: AdminSettings;
  onSettingsSaved: (next: AdminSettings) => void;
  auditLogs: AdminAuditLog[];
  notify: (msg: string, kind?: "ok" | "err") => void;
}) {
  const [site, setSite] = useState(settings.site);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await saveAdminSettings({ ...settings, site });
      onSettingsSaved(saved);
      notify("Site configuration saved.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save site config", "err");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-8">
      <div className="border-b border-line pb-4">
        <h2 className="font-display text-2xl text-ink">Site Settings & Audit Log</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Control registration, grievance contact, site-wide bilingual announcements, and review admin history.
        </p>
      </div>

      <form onSubmit={(e) => void save(e)} className="rounded-[var(--radius-card)] border border-line bg-paper p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-ink">
            Grievance Officer Email (DPDP)
            <input
              type="email"
              value={site.grievanceEmail}
              onChange={(e) => setSite((p) => ({ ...p, grievanceEmail: e.target.value }))}
              placeholder="privacy@phodnidiaries.com"
              className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm font-normal text-ink"
            />
          </label>
          <label className="text-sm font-semibold text-ink">
            Support Email
            <input
              type="email"
              value={site.supportEmail}
              onChange={(e) => setSite((p) => ({ ...p, supportEmail: e.target.value }))}
              placeholder="hello@phodnidiaries.com"
              className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm font-normal text-ink"
            />
          </label>
          <label className="text-sm font-semibold text-ink">
            Announcement Banner (EN)
            <input
              type="text"
              value={site.announcementEn}
              onChange={(e) => setSite((p) => ({ ...p, announcementEn: e.target.value }))}
              placeholder="Leave blank to hide banner"
              className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm font-normal text-ink"
            />
          </label>
          <label className="text-sm font-semibold text-ink">
            Announcement Banner (HI)
            <input
              type="text"
              value={site.announcementHi}
              onChange={(e) => setSite((p) => ({ ...p, announcementHi: e.target.value }))}
              placeholder="बैनर छिपाने के लिए खाली छोड़ें"
              className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm font-normal text-ink"
            />
          </label>
          <label className="text-sm font-semibold text-ink">
            Auto-publish after this many approved recipes (0 = always review)
            <input
              type="number"
              min={0}
              max={50}
              value={site.autoPublishThreshold}
              onChange={(e) => setSite((p) => ({ ...p, autoPublishThreshold: Number(e.target.value) || 0 }))}
              className="font-mono-num mt-1 h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm font-normal text-ink"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={site.registrationOpen}
            onChange={(e) => setSite((p) => ({ ...p, registrationOpen: e.target.checked }))}
            className="h-4 w-4 accent-leaf"
          />
          Allow new account registrations
        </label>

        <button
          type="submit"
          disabled={saving}
          className="press-tactile h-10 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-chilli disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save site settings"}
        </button>
      </form>

      {/* Audit Log */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Audit Log ({auditLogs.length})
        </h3>
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-paper">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-line bg-cream-deep/60 uppercase tracking-[0.1em] text-ink-soft">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Target</th>
                <th className="px-4 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-ink-soft">
                    No admin actions recorded yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="font-mono-num px-4 py-2.5 text-ink-soft whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-ink">{l.actorName}</td>
                    <td className="font-mono-num px-4 py-2.5 text-chilli">{l.action}</td>
                    <td className="font-mono-num px-4 py-2.5 text-ink">{l.target}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{l.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
