import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  expireEdit,
  fetchEdits,
  fetchModerationQueue,
  fetchSubmissions,
  moderateSubmission,
  resolveEdit,
  resolveReport,
} from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t, tx } from "../lib/i18n";
import { PERSONAS, type EditSuggestion, type Lang, type LLMProviderId, type PersonaId, type ReportItem, type Submission } from "../lib/types";

export function ProfilePage({ lang }: { lang: Lang }) {
  const { personaId, setPersonaId, user, refresh, localCliEnabled, availableClis, aiSettings, setAiSettings } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") ?? "submissions") as "submissions" | "edits" | "moderation";

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [edits, setEdits] = useState<EditSuggestion[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [subs, ed, mod] = await Promise.all([
        fetchSubmissions(),
        fetchEdits(),
        fetchModerationQueue(),
      ]);
      setSubmissions(subs);
      setEdits(ed);
      setReports(mod.reports ?? []);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleModSub(id: string, action: "publish" | "needs_changes" | "reject") {
    try {
      await moderateSubmission(id, { action, note: noteById[id] ?? "", modName: user.name });
      setToast(`Submission marked: ${action}`);
      await loadData();
      await refresh();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  async function handleResolveEdit(id: string, action: "approve" | "reject") {
    try {
      await resolveEdit(id, { action, resolverName: user.name, note: noteById[id] ?? "" });
      setToast(`Edit ${action}d`);
      await loadData();
      await refresh();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  async function handleExpire(id: string) {
    try {
      await expireEdit(id);
      setToast("14 days simulated — edit escalated to moderator queue!");
      await loadData();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  async function handleReportAction(id: string, action: "dismiss" | "hide") {
    try {
      await resolveReport(id, action);
      setToast(`Report ${action}ed`);
      await loadData();
      await refresh();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  const pendingSubs = submissions.filter((s) => s.status === "in_review");
  const pendingEdits = edits.filter((e) => e.status === "pending" || e.status === "escalated");

  return (
    <div className="px-4 pt-5">
      <h1 className="font-display text-3xl">{t(lang, "profileTitle")}</h1>

      {/* Language Switch */}
      <h2 className="mt-4 text-sm font-bold uppercase tracking-wide text-ink-soft">{t(lang, "language")}</h2>
      <div className="mt-2 flex gap-2">
        <Link
          to="/en/profile"
          className={`rounded-full border px-4 py-1.5 font-semibold ${
            lang === "en" ? "border-ink bg-ink text-cream" : "border-line bg-paper"
          }`}
        >
          English
        </Link>
        <Link
          to="/hi/profile"
          className={`rounded-full border px-4 py-1.5 font-semibold ${
            lang === "hi" ? "border-ink bg-ink text-cream" : "border-line bg-paper"
          }`}
        >
          हिंदी
        </Link>
      </div>

      {/* Prototype Persona Switcher */}
      <div className="mt-5 rounded-2xl border border-line bg-paper p-4">
        <h2 className="font-bold">{t(lang, "demoAccount")}</h2>
        <p className="text-xs text-ink-soft">{t(lang, "demoAccountSub")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["guest", "meena", "dhawal"] as PersonaId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setPersonaId(id)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                personaId === id ? "border-chilli bg-chilli text-cream" : "border-line bg-cream"
              }`}
            >
              {PERSONAS[id].name}
            </button>
          ))}
        </div>
      </div>

      {/* Per-user AI Import Engine Settings (Browser-only) */}
      <div className="mt-5 rounded-2xl border border-line bg-paper p-4">
        <h2 className="font-bold">{t(lang, "aiSettingsTitle")}</h2>
        <p className="text-xs text-ink-soft">{t(lang, "aiSettingsSub")}</p>
        <div className="mt-3 flex gap-1 rounded-full border border-line bg-cream p-1 text-xs font-semibold">
          {(
            [
              ["default", "aiModeDefault"],
              ["byok", "aiModeBYOK"],
              ["cli", "aiModeCLI"],
            ] as const
          ).map(([m, labelKey]) => (
            <button
              key={m}
              type="button"
              onClick={() => setAiSettings({ ...aiSettings, mode: m })}
              className={`flex-1 rounded-full py-1.5 ${
                aiSettings.mode === m ? "bg-ink text-cream" : ""
              }`}
            >
              {t(lang, labelKey)}
            </button>
          ))}
        </div>

        {aiSettings.mode === "byok" && (
          <div className="mt-3 space-y-2.5 text-sm">
            <select
              value={aiSettings.provider}
              onChange={(e) => setAiSettings({ ...aiSettings, provider: e.target.value as LLMProviderId })}
              className="h-10 w-full rounded-xl border border-line bg-cream px-3 font-semibold"
            >
              <option value="gemini">Google Gemini (default: gemini-2.0-flash)</option>
              <option value="anthropic">Anthropic Claude (default: claude-3-5-haiku)</option>
              <option value="openai">OpenAI (default: gpt-4o-mini)</option>
              <option value="grok">xAI Grok (default: grok-3-mini)</option>
              <option value="custom">Custom OpenAI-compatible (OpenRouter / Ollama / proxy)</option>
            </select>
            <input
              type="password"
              autoComplete="off"
              value={aiSettings.apiKey}
              onChange={(e) => setAiSettings({ ...aiSettings, apiKey: e.target.value })}
              placeholder="Paste your API key"
              className="h-10 w-full rounded-xl border border-line bg-paper px-3"
            />
            <input
              type="text"
              value={aiSettings.model}
              onChange={(e) => setAiSettings({ ...aiSettings, model: e.target.value })}
              placeholder="Optional model override"
              className="h-10 w-full rounded-xl border border-line bg-paper px-3"
            />
            {aiSettings.provider === "custom" && (
              <input
                type="url"
                value={aiSettings.baseUrl}
                onChange={(e) => setAiSettings({ ...aiSettings, baseUrl: e.target.value })}
                placeholder="Base URL (e.g. https://openrouter.ai/api/v1)"
                className="h-10 w-full rounded-xl border border-line bg-paper px-3"
              />
            )}
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-ink-soft">{t(lang, "aiKeyPrivacy")}</p>
              {aiSettings.apiKey && (
                <button
                  type="button"
                  onClick={() => setAiSettings({ ...aiSettings, apiKey: "" })}
                  className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-semibold text-chilli"
                >
                  {t(lang, "aiClearKey")}
                </button>
              )}
            </div>
          </div>
        )}

        {aiSettings.mode === "cli" && (
          <div className="mt-3 text-sm">
            {localCliEnabled && availableClis.length > 0 ? (
              <>
                <p className="text-xs text-ink-soft">{t(lang, "aiCliLocalNote")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {availableClis.map((cli) => (
                    <button
                      key={cli}
                      type="button"
                      onClick={() => setAiSettings({ ...aiSettings, cli })}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        aiSettings.cli === cli ? "border-leaf bg-leaf-soft text-leaf" : "border-line bg-cream"
                      }`}
                    >
                      {cli}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="rounded-xl bg-turmeric-soft px-3 py-2 text-xs text-ink">
                {t(lang, "aiCliHostedNote")}
              </p>
            )}
          </div>
        )}
      </div>

      {toast && (
        <p className="mt-3 rounded-xl bg-leaf-soft px-3 py-2 text-sm font-semibold text-leaf">{toast}</p>
      )}

      {/* Tabs */}
      <div className="mt-5 flex gap-1 rounded-full border border-line bg-paper p-1 text-xs font-semibold">
        {(
          [
            ["submissions", "tabSubmissions"],
            ["edits", "tabEdits"],
            ["moderation", "tabModeration"],
          ] as const
        ).map(([key, labelKey]) => (
          <button
            key={key}
            type="button"
            onClick={() => setParams({ tab: key }, { replace: true })}
            className={`flex-1 rounded-full py-2 ${tab === key ? "bg-ink text-cream" : ""}`}
          >
            {t(lang, labelKey)}
            {key === "moderation" && pendingSubs.length + reports.length > 0
              ? ` (${pendingSubs.length + reports.length})`
              : ""}
          </button>
        ))}
      </div>

      {/* My Submissions */}
      {tab === "submissions" && (
        <div className="mt-4 space-y-3">
          {submissions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-ink-soft">
              {t(lang, "noSubmissions")}
            </p>
          ) : (
            submissions.map((sub) => (
              <div key={sub.id} className="rounded-2xl border border-line bg-paper p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{tx(lang, sub.recipe.title)}</p>
                    <p className="text-xs text-ink-soft">by {sub.authorName}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      sub.status === "published"
                        ? "bg-leaf-soft text-leaf"
                        : sub.status === "in_review"
                          ? "bg-turmeric-soft text-ink"
                          : "bg-chilli-soft text-chilli"
                    }`}
                  >
                    {sub.status.replace("_", " ")}
                  </span>
                </div>
                {sub.reviewNote && <p className="mt-2 text-sm text-ink-soft">{sub.reviewNote}</p>}
                {sub.status === "published" && (
                  <Link
                    to={href(lang, `/recipe/${sub.recipe.slug}`)}
                    className="mt-2 inline-block text-sm font-semibold text-chilli underline"
                  >
                    Open live recipe →
                  </Link>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Edit Suggestions */}
      {tab === "edits" && (
        <div className="mt-4 space-y-3">
          {edits.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-ink-soft">
              {t(lang, "noEdits")}
            </p>
          ) : (
            edits.map((ed) => (
              <div key={ed.id} className="rounded-2xl border border-line bg-paper p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{tx(lang, ed.recipeTitle)}</p>
                    <p className="text-xs text-ink-soft">
                      Proposed by {ed.proposerName} · Owner: {ed.ownerName}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      ed.status === "approved"
                        ? "bg-leaf-soft text-leaf"
                        : ed.status === "escalated"
                          ? "bg-chilli-soft text-chilli"
                          : ed.status === "pending"
                            ? "bg-turmeric-soft text-ink"
                            : "bg-line text-ink-soft"
                    }`}
                  >
                    {ed.status}
                  </span>
                </div>
                <p className="mt-2 text-sm">{ed.reason}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-cream p-2">
                    <p className="font-bold">{t(lang, "beforeLabel")}</p>
                    <p className="mt-1">Servings: {ed.before.baseServings}</p>
                    <p className="mt-1 line-clamp-4">{ed.before.steps[0]?.text[lang]}</p>
                  </div>
                  <div className="rounded-xl bg-leaf-soft p-2">
                    <p className="font-bold text-leaf">{t(lang, "afterLabel")}</p>
                    <p className="mt-1">Servings: {ed.after.baseServings}</p>
                    <p className="mt-1 line-clamp-4">{ed.after.steps[0]?.text[lang]}</p>
                  </div>
                </div>
                {(ed.status === "pending" || ed.status === "escalated") && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResolveEdit(ed.id, "approve")}
                      className="h-9 rounded-full bg-leaf px-3 text-xs font-bold text-cream"
                    >
                      {t(lang, "approve")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveEdit(ed.id, "reject")}
                      className="h-9 rounded-full border border-line px-3 text-xs font-bold"
                    >
                      {t(lang, "reject")}
                    </button>
                    {ed.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => void handleExpire(ed.id)}
                        className="h-9 rounded-full bg-turmeric-soft px-3 text-xs font-bold text-ink"
                      >
                        {t(lang, "simulate14Days")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Moderation Queue */}
      {tab === "moderation" && (
        <div className="mt-4 space-y-5">
          <section>
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink-soft">
              Pending Submissions ({pendingSubs.length})
            </h3>
            {pendingSubs.length === 0 ? (
              <p className="mt-2 text-sm text-ink-soft">All caught up!</p>
            ) : (
              <div className="mt-2 space-y-3">
                {pendingSubs.map((sub) => (
                  <div key={sub.id} className="rounded-2xl border border-line bg-paper p-4">
                    <p className="font-bold">{tx(lang, sub.recipe.title)}</p>
                    <p className="text-xs text-ink-soft">by {sub.authorName}</p>
                    {sub.safetyWarnings.length > 0 && (
                      <p className="mt-2 rounded-lg bg-chilli-soft px-2.5 py-1 text-xs font-semibold text-chilli">
                        {sub.safetyWarnings.length} safety flag(s)
                      </p>
                    )}
                    {sub.duplicates.length > 0 && (
                      <p className="mt-1 rounded-lg bg-turmeric-soft px-2.5 py-1 text-xs font-semibold">
                        Duplicate match: {tx(lang, sub.duplicates[0].title)}
                      </p>
                    )}
                    <input
                      type="text"
                      placeholder="Optional moderator note"
                      value={noteById[sub.id] ?? ""}
                      onChange={(e) => setNoteById({ ...noteById, [sub.id]: e.target.value })}
                      className="mt-2 h-9 w-full rounded-lg border border-line px-2.5 text-xs"
                    />
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleModSub(sub.id, "publish")}
                        className="h-9 rounded-full bg-leaf px-3 text-xs font-bold text-cream"
                      >
                        {t(lang, "approve")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleModSub(sub.id, "needs_changes")}
                        className="h-9 rounded-full bg-turmeric-soft px-3 text-xs font-bold"
                      >
                        {t(lang, "needsChanges")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleModSub(sub.id, "reject")}
                        className="h-9 rounded-full bg-chilli-soft px-3 text-xs font-bold text-chilli"
                      >
                        {t(lang, "reject")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink-soft">
              Open Edits ({pendingEdits.length})
            </h3>
            <div className="mt-2 space-y-2">
              {pendingEdits.map((ed) => (
                <div key={ed.id} className="rounded-xl border border-line bg-paper p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="font-bold">{tx(lang, ed.recipeTitle)}</span>
                    <span className="text-xs font-semibold uppercase text-chilli">{ed.status}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-soft">{ed.reason}</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResolveEdit(ed.id, "approve")}
                      className="h-8 rounded-full bg-leaf px-3 text-xs font-bold text-cream"
                    >
                      {t(lang, "approve")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveEdit(ed.id, "reject")}
                      className="h-8 rounded-full border border-line px-3 text-xs font-bold"
                    >
                      {t(lang, "reject")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink-soft">
              Open Reports ({reports.length})
            </h3>
            {reports.length === 0 ? (
              <p className="mt-2 text-sm text-ink-soft">{t(lang, "noReports")}</p>
            ) : (
              <div className="mt-2 space-y-2">
                {reports.map((rep) => (
                  <div key={rep.id} className="rounded-xl border border-line bg-paper p-3 text-sm">
                    <p className="font-bold">{tx(lang, rep.recipeTitle)}</p>
                    <p className="text-xs text-chilli font-semibold">
                      {rep.reason} · by {rep.reporterName}
                    </p>
                    {rep.details && <p className="mt-1 text-xs text-ink-soft">{rep.details}</p>}
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleReportAction(rep.id, "dismiss")}
                        className="h-8 rounded-full bg-leaf px-3 text-xs font-bold text-cream"
                      >
                        {t(lang, "dismissReport")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReportAction(rep.id, "hide")}
                        className="h-8 rounded-full bg-chilli-soft px-3 text-xs font-bold text-chilli"
                      >
                        {t(lang, "keepHidden")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
