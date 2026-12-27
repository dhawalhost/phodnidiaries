import { useState } from "react";
import {
  createAdminSponsor,
  deleteAdminSponsor,
  saveAdminAdSlot,
  saveAdminSettings,
  testConnector,
  updateAdminSponsor,
} from "../../lib/api";
import type {
  AdminSettings,
  AdPlacement,
  AdProvider,
  AdSlotConfig,
  ConnectorInfo,
  ImportJobSummary,
  SponsorItem,
} from "../../lib/types";

const PLACEMENT_LABELS: Record<AdPlacement, string> = {
  feed: "Home Feed Slot",
  recipe_after_ingredients: "Recipe · After Ingredients",
  recipe_before_community: "Recipe · Before Community",
};

export function AdminAITab({
  settings,
  onSettingsSaved,
  connectors,
  connectorsEnabled,
  imports,
  onReload,
  notify,
}: {
  settings: AdminSettings;
  onSettingsSaved: (next: AdminSettings) => void;
  connectors: ConnectorInfo[];
  connectorsEnabled: boolean;
  imports: ImportJobSummary[];
  onReload: () => Promise<void>;
  notify: (msg: string, kind?: "ok" | "err") => void;
}) {
  const [ai, setAi] = useState(settings.ai);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  async function saveAI(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await saveAdminSettings({ ...settings, ai });
      onSettingsSaved(saved);
      notify("AI runtime configuration saved.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save AI settings", "err");
    } finally {
      setSaving(false);
    }
  }

  async function runConnectorTest(id: string) {
    setTestingId(id);
    try {
      const res = await testConnector(id);
      notify(`${res.connector.name}: ${res.connector.authenticated ? "Connected" : res.connector.authDetail}`);
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Connector check failed", "err");
    } finally {
      setTestingId(null);
    }
  }

  return (
    <section className="space-y-8">
      <div className="border-b border-line pb-4">
        <h2 className="font-display text-2xl text-ink">AI & Import Controls</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Configure provider defaults, model IDs, daily quotas, local CLI connector access, and monitor import runs.
        </p>
      </div>

      <form onSubmit={(e) => void saveAI(e)} className="rounded-[var(--radius-card)] border border-line bg-paper p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Default Server Provider</span>
            <select
              value={ai.defaultProvider}
              onChange={(e) =>
                setAi((p) => ({ ...p, defaultProvider: e.target.value as AdminSettings["ai"]["defaultProvider"] }))
              }
              className="h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            >
              <option value="auto">Auto (first configured env key)</option>
              <option value="anthropic">Anthropic (Claude API)</option>
              <option value="gemini">Google Gemini API</option>
              <option value="deterministic">Deterministic local parser only</option>
            </select>
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Daily import limit (non-moderator)</span>
            <input
              type="number"
              min={1}
              max={500}
              value={ai.dailyImportLimit}
              onChange={(e) => setAi((p) => ({ ...p, dailyImportLimit: Number(e.target.value) || 20 }))}
              className="font-mono-num h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Anthropic Model ID</span>
            <input
              type="text"
              value={ai.anthropicModel}
              onChange={(e) => setAi((p) => ({ ...p, anthropicModel: e.target.value }))}
              className="font-mono-num h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Gemini Model ID</span>
            <input
              type="text"
              value={ai.geminiModel}
              onChange={(e) => setAi((p) => ({ ...p, geminiModel: e.target.value }))}
              className="font-mono-num h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-6 pt-2 text-sm text-ink">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={ai.allowByok}
              onChange={(e) => setAi((p) => ({ ...p, allowByok: e.target.checked }))}
              className="h-4 w-4 accent-chilli"
            />
            Allow users to supply BYOK API keys
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={ai.enableLocalCli}
              onChange={(e) => setAi((p) => ({ ...p, enableLocalCli: e.target.checked }))}
              className="h-4 w-4 accent-chilli"
            />
            Enable local CLI connectors (localhost only)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={ai.maintenanceMode}
              onChange={(e) => setAi((p) => ({ ...p, maintenanceMode: e.target.checked }))}
              className="h-4 w-4 accent-chilli"
            />
            Pause non-moderator AI imports (maintenance)
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="press-tactile h-10 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-chilli disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save AI settings"}
        </button>
      </form>

      {/* Connector overview */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
            Local CLI Connectors ({connectorsEnabled ? "Host Enabled" : "Disabled on Host"})
          </h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {connectors.map((c) => (
            <div key={c.id} className="rounded-2xl border border-line bg-paper p-4 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold text-ink">{c.name}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase ${
                    c.authenticated ? "bg-leaf-soft text-leaf" : c.installed ? "bg-turmeric-soft text-ink" : "bg-cream text-ink-soft"
                  }`}
                >
                  {c.authenticated ? "Connected" : c.installed ? "Signed out" : "Not installed"}
                </span>
              </div>
              <p className="text-xs text-ink-soft">{c.authDetail || c.plan}</p>
              {c.installed && (
                <button
                  type="button"
                  disabled={testingId === c.id}
                  onClick={() => void runConnectorTest(c.id)}
                  className="rounded-full border border-line-strong bg-cream px-3 py-1 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
                >
                  {testingId === c.id ? "Checking..." : "Check status"}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Recent imports */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Recent Import Jobs ({imports.length})
        </h3>
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-paper">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-line bg-cream-deep/60 uppercase tracking-[0.1em] text-ink-soft">
              <tr>
                <th className="px-4 py-2.5">Job</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Model</th>
                <th className="px-4 py-2.5">Stage</th>
                <th className="px-4 py-2.5 text-right">Est. Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {imports.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-ink-soft">
                    No import jobs logged yet.
                  </td>
                </tr>
              ) : (
                imports.map((j) => (
                  <tr key={j.id}>
                    <td className="font-mono-num px-4 py-2.5 text-ink">{j.id}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{j.sourceType}</td>
                    <td className="font-mono-num px-4 py-2.5 text-ink-soft">{j.modelUsed || "—"}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          j.stage === "done"
                            ? "bg-leaf-soft text-leaf"
                            : j.stage === "error"
                              ? "bg-chilli-soft text-chilli"
                              : "bg-turmeric-soft text-ink"
                        }`}
                      >
                        {j.stage}
                      </span>
                    </td>
                    <td className="font-mono-num px-4 py-2.5 text-right text-ink-soft">
                      ${(j.costUsd ?? 0).toFixed(4)}
                    </td>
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

export function AdminAdsTab({
  settings,
  onSettingsSaved,
  slots,
  sponsors,
  onReload,
  notify,
}: {
  settings: AdminSettings;
  onSettingsSaved: (next: AdminSettings) => void;
  slots: AdSlotConfig[];
  sponsors: SponsorItem[];
  onReload: () => Promise<void>;
  notify: (msg: string, kind?: "ok" | "err") => void;
}) {
  const [adsCfg, setAdsCfg] = useState(settings.ads);
  const [blockedInput, setBlockedInput] = useState((settings.ads.blockedCategories ?? []).join(", "));
  const [slotDrafts, setSlotDrafts] = useState<Record<string, AdSlotConfig>>({});
  const [savingCfg, setSavingCfg] = useState(false);

  const [newBrand, setNewBrand] = useState("");
  const [newCampaign, setNewCampaign] = useState("");
  const [newTagEN, setNewTagEN] = useState("");
  const [newTagHI, setNewTagHI] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newPlacement, setNewPlacement] = useState<AdPlacement>("feed");
  const [newCategory, setNewCategory] = useState("");
  const [creatingSp, setCreatingSp] = useState(false);

  async function saveGlobalAds(e: React.FormEvent) {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const blocked = blockedInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await saveAdminSettings({
        ...settings,
        ads: { ...adsCfg, blockedCategories: blocked },
      });
      onSettingsSaved(saved);
      notify("Global advertising & affiliate settings saved.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save ad settings", "err");
    } finally {
      setSavingCfg(false);
    }
  }

  async function saveSlot(slot: AdSlotConfig) {
    const draft = slotDrafts[slot.id] ?? slot;
    try {
      await saveAdminAdSlot(draft);
      notify(`Saved slot ${draft.id}.`);
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save slot", "err");
    }
  }

  async function addSponsor(e: React.FormEvent) {
    e.preventDefault();
    setCreatingSp(true);
    try {
      await createAdminSponsor({
        brandName: newBrand,
        campaignLabel: newCampaign || newBrand,
        tagline: { en: newTagEN, hi: newTagHI },
        cta: { en: "Learn more", hi: "अधिक जानें" },
        targetUrl: newUrl,
        placement: newPlacement,
        category: newCategory,
        isActive: true,
      });
      setNewBrand("");
      setNewCategory("");
      setNewCampaign("");
      setNewTagEN("");
      setNewTagHI("");
      setNewUrl("");
      notify("Direct sponsor created.");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not create sponsor", "err");
    } finally {
      setCreatingSp(false);
    }
  }

  async function toggleSponsor(sp: SponsorItem) {
    try {
      await updateAdminSponsor({ ...sp, isActive: !sp.isActive });
      notify(`${sp.brandName} ${!sp.isActive ? "activated" : "paused"}.`);
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update sponsor", "err");
    }
  }

  async function removeSponsor(sp: SponsorItem) {
    if (!window.confirm(`Delete sponsor "${sp.brandName}"?`)) return;
    try {
      await deleteAdminSponsor(sp.id);
      notify(`Removed ${sp.brandName}.`);
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete sponsor", "err");
    }
  }

  return (
    <section className="space-y-8">
      <div className="border-b border-line pb-4">
        <h2 className="font-display text-2xl text-ink">Ads, Sponsors & Affiliates</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Provider-agnostic placements (Direct Sponsors, Google AdSense, or Google Ad Manager). Never shown in Cook Mode; DPDP non-personalised by default.
        </p>
      </div>

      {/* Global Ads Config */}
      <form onSubmit={(e) => void saveGlobalAds(e)} className="rounded-[var(--radius-card)] border border-line bg-paper p-5 space-y-4">
        <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={adsCfg.enabled}
            onChange={(e) => setAdsCfg((p) => ({ ...p, enabled: e.target.checked }))}
            className="h-4.5 w-4.5 accent-chilli"
          />
          Master switch: Enable advertising across permitted slots
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">AdSense Publisher ID</span>
            <input
              type="text"
              value={adsCfg.adsensePublisherId}
              onChange={(e) => setAdsCfg((p) => ({ ...p, adsensePublisherId: e.target.value }))}
              placeholder="ca-pub-xxxxxxxxxxxxxxxx"
              className="font-mono-num h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Amazon India Affiliate Tag</span>
            <input
              type="text"
              value={adsCfg.amazonAffiliateTag}
              onChange={(e) => setAdsCfg((p) => ({ ...p, amazonAffiliateTag: e.target.value }))}
              placeholder="phodni-21"
              className="font-mono-num h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Max feed ad frequency (cards per ad)</span>
            <input
              type="number"
              min={4}
              max={20}
              value={adsCfg.maxFeedFrequency}
              onChange={(e) => setAdsCfg((p) => ({ ...p, maxFeedFrequency: Number(e.target.value) || 8 }))}
              className="font-mono-num h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Blocked Categories</span>
            <input
              type="text"
              value={blockedInput}
              onChange={(e) => setBlockedInput(e.target.value)}
              placeholder="gambling, alcohol, miracle-weight-loss"
              className="h-10 w-full rounded-lg border border-line-strong bg-cream px-3 text-sm text-ink"
            />
            <span className="block text-xs text-ink-soft">
              Direct sponsors in these categories can't be added and stop showing. For AdSense, block the same categories in your AdSense account too.
            </span>
          </label>
        </div>

        <label className="block space-y-1.5 text-sm">
          <span className="font-semibold text-ink">Extra /ads.txt lines</span>
          <textarea
            rows={2}
            value={adsCfg.adsTxtExtra}
            onChange={(e) => setAdsCfg((p) => ({ ...p, adsTxtExtra: e.target.value }))}
            placeholder="Optional extra seller entries served at /ads.txt"
            className="font-mono-num w-full rounded-lg border border-line-strong bg-cream p-3 text-xs text-ink"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={savingCfg}
            className="press-tactile h-10 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-chilli disabled:opacity-50"
          >
            {savingCfg ? "Saving..." : "Save ad settings"}
          </button>
          <a
            href="/ads.txt"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-ink-soft underline hover:text-chilli"
          >
            Inspect live /ads.txt
          </a>
        </div>
      </form>

      {/* Slot Editors */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Placement Slots (3 permitted)
        </h3>
        <div className="grid gap-4">
          {slots.map((slot) => {
            const draft = slotDrafts[slot.id] ?? slot;
            return (
              <div key={slot.id} className="rounded-2xl border border-line bg-paper p-4 flex flex-wrap items-end gap-4">
                <div className="min-w-[180px] flex-1">
                  <p className="font-semibold text-ink">{PLACEMENT_LABELS[slot.placement]}</p>
                  <p className="font-mono-num text-[0.7rem] text-ink-soft">{slot.id}</p>
                </div>
                <label className="text-xs font-semibold text-ink-soft">
                  Provider
                  <select
                    value={draft.provider}
                    onChange={(e) =>
                      setSlotDrafts((p) => ({ ...p, [slot.id]: { ...draft, provider: e.target.value as AdProvider } }))
                    }
                    className="mt-1 block h-9 rounded-lg border border-line-strong bg-cream px-2.5 text-xs font-semibold text-ink"
                  >
                    <option value="none">None (collapsed)</option>
                    <option value="direct">Direct Sponsor</option>
                    <option value="adsense">Google AdSense</option>
                    <option value="gam">Google Ad Manager (GPT)</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-ink-soft">
                  Unit / Slot ID
                  <input
                    type="text"
                    value={draft.unitCode}
                    onChange={(e) =>
                      setSlotDrafts((p) => ({ ...p, [slot.id]: { ...draft, unitCode: e.target.value } }))
                    }
                    placeholder="Slot ID or /net/unit"
                    className="font-mono-num mt-1 block h-9 w-44 rounded-lg border border-line-strong bg-cream px-2.5 text-xs text-ink"
                  />
                </label>
                <label className="flex h-9 items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) =>
                      setSlotDrafts((p) => ({ ...p, [slot.id]: { ...draft, enabled: e.target.checked } }))
                    }
                    className="h-4 w-4 accent-leaf"
                  />
                  Enabled
                </label>
                <button
                  type="button"
                  onClick={() => void saveSlot(slot)}
                  className="h-9 rounded-full border border-ink bg-paper px-4 text-xs font-semibold text-ink hover:bg-ink hover:text-paper"
                >
                  Save slot
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Direct Sponsors CRUD */}
      <div className="space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
          Direct Brand Sponsors ({sponsors.length})
        </h3>
        <form onSubmit={(e) => void addSponsor(e)} className="rounded-[var(--radius-card)] border border-line bg-cream-deep/40 p-5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input
              required
              type="text"
              value={newBrand}
              onChange={(e) => setNewBrand(e.target.value)}
              placeholder="Brand name *"
              className="h-9 rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            />
            <input
              type="text"
              value={newCampaign}
              onChange={(e) => setNewCampaign(e.target.value)}
              placeholder="Campaign headline"
              className="h-9 rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            />
            <input
              required
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://brand.example *"
              className="h-9 rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            />
            <input
              type="text"
              value={newTagEN}
              onChange={(e) => setNewTagEN(e.target.value)}
              placeholder="Tagline (EN)"
              className="h-9 rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            />
            <input
              type="text"
              value={newTagHI}
              onChange={(e) => setNewTagHI(e.target.value)}
              placeholder="Tagline (HI)"
              className="h-9 rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            />
            <input
              type="text"
              required
              list="sponsor-categories"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="Category (e.g. spices, dairy)"
              aria-label="Sponsor category"
              className="h-9 rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            />
            <datalist id="sponsor-categories">
              {["spices", "dairy", "flour-and-grains", "cooking-oil", "kitchen-appliances", "cookware", "grocery-delivery", "packaged-food", "health-and-wellness", "other"].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <select
              value={newPlacement}
              onChange={(e) => setNewPlacement(e.target.value as AdPlacement)}
              className="h-9 rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            >
              <option value="feed">Home Feed Slot</option>
              <option value="recipe_after_ingredients">Recipe · After Ingredients</option>
              <option value="recipe_before_community">Recipe · Before Community</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={creatingSp}
            className="rounded-full bg-leaf px-4 py-1.5 text-xs font-semibold text-paper disabled:opacity-50"
          >
            {creatingSp ? "Adding..." : "Add direct sponsor"}
          </button>
        </form>

        <div className="space-y-2.5">
          {sponsors.map((sp) => (
            <div key={sp.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper p-4">
              <div className="min-w-0">
                <p className="font-semibold text-ink">
                  {sp.brandName} · <span className="font-normal text-ink-soft">{sp.campaignLabel}</span>
                </p>
                <p className="font-mono-num text-xs text-ink-soft">
                  {sp.placement} · {sp.category || "no category"} · {sp.targetUrl}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void toggleSponsor(sp)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    sp.isActive ? "bg-leaf-soft text-leaf" : "bg-cream text-ink-soft border border-line"
                  }`}
                >
                  {sp.isActive ? "Active" : "Paused"}
                </button>
                <button
                  type="button"
                  onClick={() => void removeSponsor(sp)}
                  className="rounded-full border border-chilli/40 bg-chilli-soft px-3 py-1 text-xs font-semibold text-chilli"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
