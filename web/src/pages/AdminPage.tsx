import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AdminAdsTab, AdminAITab } from "../components/admin/AdminAIAds";
import { AdminModerationTab } from "../components/admin/AdminModeration";
import { AdminPoliciesTab, AdminSettingsTab } from "../components/admin/AdminPoliciesSettings";
import { AdminRecipesTab, AdminUsersTab } from "../components/admin/AdminUsersRecipes";
import { AuthPanel } from "../components/AuthPanel";
import {
  fetchAdminAds,
  fetchAdminAudit,
  fetchAdminImports,
  fetchAdminOverview,
  fetchAdminPolicies,
  fetchAdminRecipes,
  fetchAdminSettings,
  fetchAdminUsers,
  fetchConnectors,
  fetchModerationQueue,
} from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t } from "../lib/i18n";
import type {
  AdminAuditLog,
  AdminOverview,
  AdminSettings,
  AdSlotConfig,
  AuthUser,
  ConnectorInfo,
  EditSuggestion,
  EnrichedRecipe,
  ImportJobSummary,
  Lang,
  PolicyDocument,
  ReportItem,
  SponsorItem,
  Submission,
} from "../lib/types";

type AdminTab =
  | "overview"
  | "users"
  | "recipes"
  | "moderation"
  | "ai"
  | "ads"
  | "policies"
  | "settings";

const TABS: { id: AdminTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "users", label: "Users & Roles" },
  { id: "recipes", label: "Recipes" },
  { id: "moderation", label: "Moderation" },
  { id: "ai", label: "AI & Imports" },
  { id: "ads", label: "Ads & Sponsors" },
  { id: "policies", label: "Policies" },
  { id: "settings", label: "Settings & Audit" },
];

export function AdminPage({ lang }: { lang: Lang }) {
  const { user, isSuperAdmin, authLoading, refresh: refreshBootstrap } = useApp();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get("tab") as AdminTab | null;
  const tab: AdminTab = rawTab && TABS.some((x) => x.id === rawTab) ? rawTab : "overview";

  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "err" } | null>(null);
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [recipes, setRecipes] = useState<EnrichedRecipe[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [edits, setEdits] = useState<EditSuggestion[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [connectorsEnabled, setConnectorsEnabled] = useState(false);
  const [imports, setImports] = useState<ImportJobSummary[]>([]);
  const [slots, setSlots] = useState<AdSlotConfig[]>([]);
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [policies, setPolicies] = useState<PolicyDocument[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  const notify = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    setToast({ msg, kind });
    window.setTimeout(() => setToast((cur) => (cur?.msg === msg ? null : cur)), 3800);
  }, []);

  const loadAll = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const [ov, us, rec, mod, cfg, con, imp, adsData, pol, aud] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminUsers(),
        fetchAdminRecipes(),
        fetchModerationQueue(),
        fetchAdminSettings(),
        fetchConnectors().catch(() => ({ enabled: false, connectors: [] })),
        fetchAdminImports(),
        fetchAdminAds(),
        fetchAdminPolicies(),
        fetchAdminAudit(),
      ]);
      setOverview(ov);
      setUsers(us);
      setRecipes(rec);
      setSubmissions(Array.isArray(mod?.submissions) ? mod.submissions : []);
      setEdits(Array.isArray(mod?.edits) ? mod.edits : []);
      setReports(Array.isArray(mod?.reports) ? mod.reports : []);
      setSettings(cfg);
      setConnectorsEnabled(con.enabled);
      setConnectors(con.connectors);
      setImports(imp);
      setSlots(adsData.slots);
      setSponsors(adsData.sponsors);
      setPolicies(pol);
      setAuditLogs(aud);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Failed to load admin portal", "err");
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, notify]);

  useEffect(() => {
    if (isSuperAdmin) {
      void loadAll();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [isSuperAdmin, authLoading, loadAll]);

  function selectTab(next: AdminTab) {
    setParams({ tab: next });
  }

  async function handleSettingsSaved(next: AdminSettings) {
    setSettings(next);
    await Promise.all([loadAll(), refreshBootstrap()]);
  }

  async function reloadAndRefresh() {
    await Promise.all([loadAll(), refreshBootstrap()]);
  }

  if (authLoading) {
    return (
      <div className="py-20 text-center text-sm text-ink-soft">
        Checking session permissions...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="mb-6 text-center">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
            Restricted Control Desk
          </p>
          <h1 className="mt-2 font-display text-4xl text-ink">{t(lang, "adminTitle")}</h1>
          <p className="mt-2 text-sm text-ink-soft">{t(lang, "adminAccessDenied")}</p>
        </div>
        <div className="rounded-[var(--radius-panel)] border border-line bg-paper p-6">
          <AuthPanel lang={lang} onSuccess={() => void loadAll()} />
        </div>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <div className="rounded-[var(--radius-panel)] border border-line bg-paper p-10 space-y-4">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
            403 · Forbidden
          </p>
          <h1 className="font-display text-3xl text-ink">{t(lang, "adminTitle")}</h1>
          <p className="text-sm text-ink-soft">{t(lang, "adminAccessDenied")}</p>
          <Link
            to={href(lang, "/profile")}
            className="inline-flex h-10 items-center rounded-full border border-ink bg-paper px-5 text-sm font-semibold text-ink hover:bg-ink hover:text-paper"
          >
            Back to Profile
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-6 pb-14">
      <header className="border-b border-line pb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
              Control Desk · Super Admin Only
            </p>
            <h1 className="mt-1.5 font-display text-4xl leading-[1.06] tracking-tight text-ink sm:text-5xl">
              {t(lang, "adminTitle")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
              {t(lang, "adminSub")}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full border border-leaf/30 bg-leaf-soft px-3 py-1 font-semibold text-leaf">
              Signed in as {user.displayName}
            </span>
          </div>
        </div>
      </header>

      {toast && (
        <div
          role="status"
          className={`mt-5 rounded-xl border px-4 py-3 text-sm font-semibold ${
            toast.kind === "err"
              ? "border-chilli/35 bg-chilli-soft text-chilli"
              : "border-leaf/35 bg-leaf-soft text-leaf"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Mobile horizontal tab strip */}
      <nav aria-label="Admin sections" className="mt-5 flex gap-2 overflow-x-auto pb-2 lg:hidden">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => selectTab(item.id)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === item.id
                ? "border-ink bg-ink text-paper"
                : "border-line bg-paper text-ink-soft hover:text-ink"
            }`}
          >
            {item.label}
            {item.id === "moderation" && (overview?.pendingSubmissions ?? 0) + (overview?.openReports ?? 0) > 0 && (
              <span className="ml-1.5 font-mono-num">
                ({(overview?.pendingSubmissions ?? 0) + (overview?.openReports ?? 0)})
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="mt-6 lg:grid lg:grid-cols-12 lg:gap-10">
        {/* Desktop left sidebar */}
        <aside className="hidden lg:col-span-3 lg:block min-w-0">
          <nav aria-label="Admin sidebar" className="sticky top-24 space-y-1">
            {TABS.map((item) => {
              const badge =
                item.id === "moderation"
                  ? (overview?.pendingSubmissions ?? 0) + (overview?.openReports ?? 0)
                  : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition-colors ${
                    tab === item.id
                      ? "bg-ink text-paper"
                      : "text-ink-soft hover:bg-cream-deep/80 hover:text-ink"
                  }`}
                >
                  <span>{item.label}</span>
                  {badge > 0 && (
                    <span
                      className={`font-mono-num rounded-full px-2 py-0.5 text-[0.7rem] ${
                        tab === item.id ? "bg-chilli text-paper" : "bg-chilli-soft text-chilli"
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main tab panel */}
        <div className="min-w-0 lg:col-span-9 mt-4 lg:mt-0">
          {loading ? (
            <div className="rounded-[var(--radius-card)] border border-line bg-paper p-10 text-center text-sm text-ink-soft">
              Loading control desk data...
            </div>
          ) : tab === "overview" && overview ? (
            <section className="space-y-8">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  {
                    label: "Total Users",
                    value: overview.usersTotal,
                    sub: `${overview.superAdminsCount ?? 0} super admin · ${overview.moderatorsCount} mod`,
                  },
                  { label: "Published Recipes", value: overview.recipesPublished, sub: `${overview.recipesHidden} hidden` },
                  {
                    label: "Moderation Queue",
                    value: overview.pendingSubmissions + overview.pendingEdits + overview.openReports,
                    sub: `${overview.pendingSubmissions} sub · ${overview.pendingEdits} edit · ${overview.openReports} report`,
                  },
                  { label: "AI Imports (24h)", value: overview.importsLast24h, sub: `$${overview.totalImportCostUsd.toFixed(4)} total est.` },
                  { label: "Active Ad Slots", value: `${overview.enabledAdSlots} / 3`, sub: settings?.ads.enabled ? "Master switch ON" : "Master switch OFF" },
                  { label: "Direct Sponsors", value: overview.activeSponsors, sub: settings?.ads.amazonAffiliateTag ? `Tag: ${settings.ads.amazonAffiliateTag}` : "No affiliate tag" },
                ].map((card) => (
                  <div key={card.label} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                      {card.label}
                    </p>
                    <p className="font-display mt-2 text-3xl text-ink">{card.value}</p>
                    <p className="font-mono-num mt-1 text-xs text-ink-soft">{card.sub}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <div className="flex items-baseline justify-between border-b border-line pb-3">
                  <h2 className="font-display text-xl text-ink">Recent Admin Activity</h2>
                  <button
                    type="button"
                    onClick={() => selectTab("settings")}
                    className="text-xs font-semibold text-chilli hover:underline"
                  >
                    Full audit log
                  </button>
                </div>
                {overview.recentAudit.length === 0 ? (
                  <p className="py-6 text-sm text-ink-soft">No admin changes recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {overview.recentAudit.slice(0, 8).map((l) => (
                      <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                        <div className="min-w-0">
                          <span className="font-semibold text-ink">{l.actorName}</span>{" "}
                          <span className="font-mono-num text-xs text-chilli">{l.action}</span>{" "}
                          <span className="font-mono-num text-xs text-ink-soft">{l.target}</span>
                        </div>
                        <span className="font-mono-num text-xs text-ink-soft">
                          {new Date(l.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ) : tab === "users" ? (
            <AdminUsersTab users={users} currentUserId={user.id} onReload={reloadAndRefresh} notify={notify} />
          ) : tab === "recipes" ? (
            <AdminRecipesTab lang={lang} recipes={recipes} onReload={reloadAndRefresh} notify={notify} />
          ) : tab === "moderation" ? (
            <AdminModerationTab
              lang={lang}
              submissions={submissions}
              edits={edits}
              reports={reports}
              modName={user.displayName}
              onReload={reloadAndRefresh}
              notify={notify}
            />
          ) : tab === "ai" && settings ? (
            <AdminAITab
              settings={settings}
              onSettingsSaved={handleSettingsSaved}
              connectors={connectors}
              connectorsEnabled={connectorsEnabled}
              imports={imports}
              onReload={reloadAndRefresh}
              notify={notify}
            />
          ) : tab === "ads" && settings ? (
            <AdminAdsTab
              settings={settings}
              onSettingsSaved={handleSettingsSaved}
              slots={slots}
              sponsors={sponsors}
              onReload={reloadAndRefresh}
              notify={notify}
            />
          ) : tab === "policies" ? (
            <AdminPoliciesTab policies={policies} onReload={reloadAndRefresh} notify={notify} />
          ) : tab === "settings" && settings ? (
            <AdminSettingsTab
              settings={settings}
              onSettingsSaved={handleSettingsSaved}
              auditLogs={auditLogs}
              notify={notify}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
