import { useState } from "react";
import { Link } from "react-router-dom";
import {
  deleteAdminRecipe,
  deleteAdminUser,
  revokeAdminUserSessions,
  updateAdminRecipe,
  updateAdminUserRole,
} from "../../lib/api";
import { href, tx } from "../../lib/i18n";
import type { AuthUser, ContributorLevel, EnrichedRecipe, Lang } from "../../lib/types";

const LEVELS: { value: ContributorLevel; label: string }[] = [
  { value: "new", label: "New" },
  { value: "contributor", label: "Contributor" },
  { value: "trusted", label: "Trusted" },
  { value: "moderator", label: "Moderator" },
  { value: "super_admin", label: "Super Admin" },
];

export function AdminUsersTab({
  users,
  currentUserId,
  onReload,
  notify,
}: {
  users: AuthUser[];
  currentUserId: string;
  onReload: () => Promise<void>;
  notify: (msg: string, kind?: "ok" | "err") => void;
}) {
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = users.filter((u) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.contributorLevel.toLowerCase().includes(q)
    );
  });

  async function changeRole(u: AuthUser, role: ContributorLevel) {
    if (u.contributorLevel === "super_admin" && role !== "super_admin") {
      if (!window.confirm(`Revoke Super Admin access from ${u.displayName} (${u.email})?`)) return;
    } else if (role === "super_admin" && u.contributorLevel !== "super_admin") {
      if (!window.confirm(`Grant INTERNAL Super Admin access to ${u.displayName} (${u.email})? They will have full control over users, recipes, AI, ads, and policies.`)) return;
    }
    setBusyId(u.id);
    try {
      await updateAdminUserRole(u.id, role);
      notify(`Updated ${u.displayName} to ${role}.`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not update role", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function revoke(u: AuthUser) {
    setBusyId(u.id);
    try {
      await revokeAdminUserSessions(u.id);
      notify(`Signed out all sessions for ${u.displayName}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not revoke sessions", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(u: AuthUser) {
    if (!window.confirm(`Delete account for ${u.displayName} (${u.email})? Published recipes will stay as 'Former member'.`)) {
      return;
    }
    setBusyId(u.id);
    try {
      await deleteAdminUser(u.id, true);
      notify(`Deleted account ${u.email}.`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not delete user", "err");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <h2 className="font-display text-2xl text-ink">Users & Roles</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Manage contributor levels, DPDP consent status, active sessions, and account removal.
          </p>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, email, or role..."
          className="h-10 w-full rounded-full border border-line-strong bg-paper px-4 text-sm text-ink sm:w-72"
        />
      </div>

      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-paper">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line bg-cream-deep/60 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">DPDP Consent</th>
              <th className="px-4 py-3">Joined</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-ink-soft">
                  No users match this filter.
                </td>
              </tr>
            ) : (
              filtered.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className="hover:bg-cream/50">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-ink">
                        {u.displayName} {isSelf && <span className="ml-1 text-xs font-normal text-chilli">(You)</span>}
                      </p>
                      <p className="text-xs text-ink-soft">{u.email}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        aria-label={`Role for ${u.displayName}`}
                        disabled={busyId === u.id}
                        value={u.contributorLevel}
                        onChange={(e) => void changeRole(u, e.target.value as ContributorLevel)}
                        className="h-9 rounded-full border border-line-strong bg-cream px-3 text-xs font-semibold text-ink"
                      >
                        {LEVELS.map((lvl) => (
                          <option key={lvl.value} value={lvl.value}>
                            {lvl.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink-soft">
                      <span className="inline-block rounded-full border border-line bg-cream px-2.5 py-0.5 mr-1">
                        Analytics: {u.consentAnalytics ? "Yes" : "No"}
                      </span>
                      <span className="inline-block rounded-full border border-line bg-cream px-2.5 py-0.5">
                        Ads: {u.consentPersonalizedAds ? "Personal" : "Contextual"}
                      </span>
                    </td>
                    <td className="font-mono-num px-4 py-3.5 text-xs text-ink-soft">
                      {new Date(u.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void revoke(u)}
                        className="rounded-full border border-line-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink mr-2 disabled:opacity-50"
                      >
                        Revoke sessions
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void remove(u)}
                          className="rounded-full border border-chilli/40 bg-chilli-soft px-3 py-1.5 text-xs font-semibold text-chilli hover:bg-chilli hover:text-paper disabled:opacity-50"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AdminRecipesTab({
  lang,
  recipes,
  onReload,
  notify,
}: {
  lang: Lang;
  recipes: EnrichedRecipe[];
  onReload: () => Promise<void>;
  notify: (msg: string, kind?: "ok" | "err") => void;
}) {
  const [query, setQuery] = useState("");
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [sponsorDraft, setSponsorDraft] = useState<Record<string, string>>({});

  const filtered = recipes.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      r.slug.toLowerCase().includes(q) ||
      r.title.en.toLowerCase().includes(q) ||
      r.title.hi.toLowerCase().includes(q) ||
      r.author.toLowerCase().includes(q) ||
      (r.sponsoredBy ?? "").toLowerCase().includes(q)
    );
  });

  async function toggleHidden(r: EnrichedRecipe) {
    setBusySlug(r.slug);
    try {
      await updateAdminRecipe(r.slug, { hidden: !r.hidden });
      notify(`${r.title.en} is now ${!r.hidden ? "hidden" : "visible"}.`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not update recipe", "err");
    } finally {
      setBusySlug(null);
    }
  }

  async function saveSponsor(r: EnrichedRecipe) {
    setBusySlug(r.slug);
    try {
      const value = (sponsorDraft[r.slug] ?? r.sponsoredBy ?? "").trim();
      await updateAdminRecipe(r.slug, { sponsoredBy: value });
      notify(value ? `Set sponsor "${value}" on ${r.title.en}.` : `Cleared sponsor on ${r.title.en}.`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not update sponsor", "err");
    } finally {
      setBusySlug(null);
    }
  }

  async function remove(r: EnrichedRecipe) {
    if (!window.confirm(`Permanently delete recipe "${r.title.en}" (${r.slug})?`)) return;
    setBusySlug(r.slug);
    try {
      await deleteAdminRecipe(r.slug);
      notify(`Deleted ${r.slug}.`);
      await onReload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not delete recipe", "err");
    } finally {
      setBusySlug(null);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <h2 className="font-display text-2xl text-ink">Recipes Ledger</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Control visibility, assign ASCI-labelled brand sponsorships, or remove recipes.
          </p>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search title, slug, author..."
          className="h-10 w-full rounded-full border border-line-strong bg-paper px-4 text-sm text-ink sm:w-72"
        />
      </div>

      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-paper">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-line bg-cream-deep/60 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
            <tr>
              <th className="px-4 py-3">Recipe</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Sponsored By</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map((r) => (
              <tr key={r.slug} className="hover:bg-cream/50">
                <td className="px-4 py-3.5">
                  <Link to={href(lang, `/recipe/${r.slug}`)} className="font-semibold text-ink hover:text-chilli">
                    {tx(lang, r.title)}
                  </Link>
                  <p className="font-mono-num text-xs text-ink-soft">
                    {r.slug} · {r.author} · {r.reportCount ?? 0} reports
                  </p>
                </td>
                <td className="px-4 py-3.5">
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      r.hidden ? "bg-chilli-soft text-chilli" : "bg-leaf-soft text-leaf"
                    }`}
                  >
                    {r.hidden ? "Hidden" : "Published"}
                  </span>
                </td>
                <td className="px-4 py-3.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={sponsorDraft[r.slug] ?? r.sponsoredBy ?? ""}
                      onChange={(e) => setSponsorDraft((p) => ({ ...p, [r.slug]: e.target.value }))}
                      placeholder="Brand name"
                      className="h-9 w-40 rounded-lg border border-line-strong bg-cream px-2.5 text-xs text-ink"
                    />
                    <button
                      type="button"
                      disabled={busySlug === r.slug}
                      onClick={() => void saveSponsor(r)}
                      className="h-9 rounded-full border border-line-strong bg-paper px-3 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    disabled={busySlug === r.slug}
                    onClick={() => void toggleHidden(r)}
                    className="rounded-full border border-line-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink mr-2 disabled:opacity-50"
                  >
                    {r.hidden ? "Unhide" : "Hide"}
                  </button>
                  <button
                    type="button"
                    disabled={busySlug === r.slug}
                    onClick={() => void remove(r)}
                    className="rounded-full border border-chilli/40 bg-chilli-soft px-3 py-1.5 text-xs font-semibold text-chilli hover:bg-chilli hover:text-paper disabled:opacity-50"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
