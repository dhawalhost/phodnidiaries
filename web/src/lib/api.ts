import type {
  AdminAuditLog,
  AdminOverview,
  AdminSettings,
  AdSlotConfig,
  AdsGlobalConfig,
  AuthUser,
  BootstrapPayload,
  ConnectorInfo,
  ConnectorLoginSession,
  ContributorLevel,
  EditSnapshot,
  EditSuggestion,
  EnrichedRecipe,
  ImportFlag,
  ImportJob,
  ImportJobSummary,
  Lang,
  PolicyDocument,
  PolicyKind,
  RatingEntry,
  Recipe,
  ReportItem,
  SafetyWarning,
  DuplicateMatch,
  SponsorItem,
  Submission,
  SuggestionItem,
  UserAISettings,
} from "./types";

const BOOTSTRAP_CACHE_KEY = "pd.bootstrap.cache";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function fetchMe(): Promise<AuthUser | null> {
  const data = await jsonFetch<{ user: AuthUser | null }>("/api/auth/me");
  return data.user ?? null;
}

export async function loginUser(payload: { email: string; password: string }): Promise<AuthUser> {
  const data = await jsonFetch<{ user: AuthUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function registerUser(payload: {
  displayName: string;
  email: string;
  password: string;
  preferredLang: Lang;
  confirmAge18: boolean;
  acceptTerms: boolean;
  consentAnalytics: boolean;
  consentPersonalizedAds: boolean;
}): Promise<AuthUser> {
  const data = await jsonFetch<{ user: AuthUser }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await jsonFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export async function updateMe(payload: {
  displayName?: string;
  preferredLang?: Lang;
  dietPref?: string;
  consentAnalytics?: boolean;
  consentPersonalizedAds?: boolean;
}): Promise<AuthUser> {
  const data = await jsonFetch<{ user: AuthUser }>("/api/auth/me", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function exportMyData(): Promise<unknown> {
  return jsonFetch<unknown>("/api/auth/export");
}

export async function deleteMyAccount(keepRecipes: boolean): Promise<void> {
  await jsonFetch<{ ok: boolean }>("/api/auth/me", {
    method: "DELETE",
    body: JSON.stringify({ keepRecipes }),
  });
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  try {
    const data = await jsonFetch<BootstrapPayload>("/api/bootstrap");
    try {
      localStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(data));
    } catch {
      // ignore quota errors
    }
    return data;
  } catch (err) {
    const cached = localStorage.getItem(BOOTSTRAP_CACHE_KEY);
    if (cached) return JSON.parse(cached) as BootstrapPayload;
    throw err;
  }
}

export async function fetchSuggestions(q: string, lang: Lang): Promise<SuggestionItem[]> {
  const data = await jsonFetch<{ suggestions: SuggestionItem[] }>(
    `/api/suggestions?q=${encodeURIComponent(q)}&lang=${lang}`,
  );
  return data.suggestions ?? [];
}

export async function fetchRecipeRatings(slug: string): Promise<RatingEntry[]> {
  const data = await jsonFetch<{ recipe: EnrichedRecipe; ratings: RatingEntry[] }>(`/api/recipes/${slug}`);
  return data.ratings ?? [];
}

export async function rateRecipe(slug: string, payload: { userId: string; userName: string; stars: number; note: string }) {
  return jsonFetch<{ recipe: EnrichedRecipe; ratings: RatingEntry[] }>(`/api/recipes/${slug}/rate`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function checkBridgeHealth(bridgeUrl: string): Promise<{ ok: boolean; clis: string[] }> {
  const base = bridgeUrl.trim().replace(/\/+$/, "");
  const res = await fetch(`${base}/health`);
  if (!res.ok) throw new Error(`Bridge returned HTTP ${res.status}`);
  const data = (await res.json()) as { ok?: boolean; clis?: string[] };
  return { ok: Boolean(data.ok), clis: Array.isArray(data.clis) ? data.clis : [] };
}

export async function fetchConnectors(): Promise<{ enabled: boolean; connectors: ConnectorInfo[] }> {
  const data = await jsonFetch<{ enabled: boolean; connectors: ConnectorInfo[] }>("/api/connectors");
  return {
    enabled: Boolean(data.enabled),
    connectors: Array.isArray(data.connectors) ? data.connectors : [],
  };
}

export async function connectConnector(id: string): Promise<ConnectorLoginSession> {
  return jsonFetch<ConnectorLoginSession>(`/api/connectors/${encodeURIComponent(id)}/connect`, {
    method: "POST",
  });
}

export async function submitConnectorCode(
  id: string,
  code: string,
): Promise<{ ok: boolean; connector: ConnectorInfo; message?: string; sessionActive?: boolean }> {
  return jsonFetch<{ ok: boolean; connector: ConnectorInfo; message?: string; sessionActive?: boolean }>(
    `/api/connectors/${encodeURIComponent(id)}/code`,
    {
      method: "POST",
      body: JSON.stringify({ code }),
    },
  );
}

export async function disconnectConnector(id: string): Promise<{ ok: boolean; connector: ConnectorInfo }> {
  return jsonFetch<{ ok: boolean; connector: ConnectorInfo }>(`/api/connectors/${encodeURIComponent(id)}/disconnect`, {
    method: "POST",
  });
}

export async function testConnector(id: string): Promise<{ connector: ConnectorInfo; pendingLogin?: boolean }> {
  return jsonFetch<{ connector: ConnectorInfo; pendingLogin?: boolean }>(`/api/connectors/${encodeURIComponent(id)}/test`, {
    method: "POST",
  });
}

export async function startImport(payload: {
  sourceType: "text" | "photo" | "website" | "video" | "json";
  rawText?: string;
  url?: string;
  photoDataUrl?: string;
  lang: Lang;
  authorName?: string;
  aiSettings?: UserAISettings;
}): Promise<ImportJob> {
  const { aiSettings, ...body } = payload;
  const headers: Record<string, string> = {};

  // Hosted companion bridge path: call user's local subscription CLI on 127.0.0.1, then send structured JSON to Go.
  if (
    body.sourceType !== "json" &&
    aiSettings?.mode === "cli" &&
    aiSettings.bridgeToken?.trim() &&
    aiSettings.cli
  ) {
    const base = (aiSettings.bridgeUrl?.trim() || "http://127.0.0.1:43115").replace(/\/+$/, "");
    const bridgeRes = await fetch(`${base}/structure`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${aiSettings.bridgeToken.trim()}`,
      },
      body: JSON.stringify({
        cli: aiSettings.cli,
        rawText: body.rawText || body.url || "",
      }),
    });
    if (!bridgeRes.ok) {
      const errData = (await bridgeRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Local bridge failed (HTTP ${bridgeRes.status})`);
    }
    const structured = (await bridgeRes.json()) as { rawJson: string };
    return jsonFetch<ImportJob>("/api/imports", {
      method: "POST",
      headers: { "X-LLM-Mode": "json" },
      body: JSON.stringify({
        ...body,
        sourceType: "json",
        rawText: structured.rawJson,
      }),
    });
  }

  if (body.sourceType === "json") {
    headers["X-LLM-Mode"] = "json";
  } else if (aiSettings && aiSettings.mode !== "default") {
    headers["X-LLM-Mode"] = aiSettings.mode;
    if (aiSettings.mode === "byok") {
      headers["X-LLM-Provider"] = aiSettings.provider;
      if (aiSettings.apiKey) headers["X-LLM-API-Key"] = aiSettings.apiKey;
      if (aiSettings.model) headers["X-LLM-Model"] = aiSettings.model;
      if (aiSettings.baseUrl) headers["X-LLM-Base-URL"] = aiSettings.baseUrl;
    } else if (aiSettings.mode === "cli" && aiSettings.cli) {
      headers["X-LLM-CLI"] = aiSettings.cli;
    }
  }
  return jsonFetch<ImportJob>("/api/imports", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

export async function getImportJob(id: string): Promise<ImportJob> {
  return jsonFetch<ImportJob>(`/api/imports/${id}`);
}

export async function submitRecipe(payload: {
  recipe: Recipe;
  authorId: string;
  authorName: string;
  safetyWarnings: SafetyWarning[];
  duplicates: DuplicateMatch[];
  flags: ImportFlag[];
}): Promise<Submission> {
  return jsonFetch<Submission>("/api/submissions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchSubmissions(): Promise<Submission[]> {
  return jsonFetch<Submission[]>("/api/submissions");
}

export async function fetchEdits(): Promise<EditSuggestion[]> {
  return jsonFetch<EditSuggestion[]>("/api/edits");
}

export async function createEditSuggestion(
  slug: string,
  payload: { proposerId: string; proposerName: string; reason: string; after: EditSnapshot },
): Promise<EditSuggestion> {
  return jsonFetch<EditSuggestion>(`/api/recipes/${slug}/edits`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function resolveEdit(id: string, payload: { action: "approve" | "reject"; resolverName: string; note?: string }) {
  return jsonFetch<EditSuggestion>(`/api/edits/${id}/resolve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function expireEdit(id: string) {
  return jsonFetch<EditSuggestion>(`/api/edits/${id}/expire`, { method: "POST" });
}

export async function createReport(
  slug: string,
  payload: { reporterId: string; reporterName: string; reason: string; details?: string },
): Promise<{ report: ReportItem; autoHidden: boolean }> {
  return jsonFetch(`/api/recipes/${slug}/report`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchModerationQueue() {
  return jsonFetch<{
    submissions: Submission[];
    edits: EditSuggestion[];
    reports: ReportItem[];
    allRecipes: EnrichedRecipe[];
  }>("/api/moderation/queue");
}

export async function moderateSubmission(id: string, payload: { action: "publish" | "needs_changes" | "reject"; note?: string; modName: string }) {
  return jsonFetch<Submission>(`/api/moderation/submissions/${id}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function resolveReport(id: string, action: "dismiss" | "hide") {
  return jsonFetch<ReportItem>(`/api/reports/${id}/resolve`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
}

// Public policy fetch
export async function fetchPolicy(kind: PolicyKind): Promise<PolicyDocument> {
  return jsonFetch<PolicyDocument>(`/api/policies/${encodeURIComponent(kind)}`);
}

// Super Admin Portal APIs (moderator only)
export async function fetchAdminOverview(): Promise<AdminOverview> {
  return jsonFetch<AdminOverview>("/api/admin/overview");
}

export async function fetchAdminUsers(): Promise<AuthUser[]> {
  const data = await jsonFetch<{ users: AuthUser[] }>("/api/admin/users");
  return Array.isArray(data.users) ? data.users : [];
}

export async function updateAdminUserRole(userId: string, contributorLevel: ContributorLevel): Promise<AuthUser> {
  const data = await jsonFetch<{ user: AuthUser }>(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    body: JSON.stringify({ contributorLevel }),
  });
  return data.user;
}

export async function revokeAdminUserSessions(userId: string): Promise<void> {
  await jsonFetch<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}/revoke-sessions`, {
    method: "POST",
  });
}

export async function deleteAdminUser(userId: string, keepRecipes: boolean): Promise<void> {
  await jsonFetch<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    body: JSON.stringify({ keepRecipes }),
  });
}

export async function fetchAdminRecipes(): Promise<EnrichedRecipe[]> {
  const data = await jsonFetch<{ recipes: EnrichedRecipe[] }>("/api/admin/recipes");
  return Array.isArray(data.recipes) ? data.recipes : [];
}

export async function updateAdminRecipe(
  slug: string,
  payload: { hidden?: boolean; sponsoredBy?: string },
): Promise<EnrichedRecipe> {
  const data = await jsonFetch<{ recipe: EnrichedRecipe }>(`/api/admin/recipes/${encodeURIComponent(slug)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.recipe;
}

export async function deleteAdminRecipe(slug: string): Promise<void> {
  await jsonFetch<{ ok: boolean }>(`/api/admin/recipes/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
}

export async function fetchAdminSettings(): Promise<AdminSettings> {
  return jsonFetch<AdminSettings>("/api/admin/settings");
}

export async function saveAdminSettings(cfg: AdminSettings): Promise<AdminSettings> {
  return jsonFetch<AdminSettings>("/api/admin/settings", {
    method: "PUT",
    body: JSON.stringify(cfg),
  });
}

export async function fetchAdminImports(): Promise<ImportJobSummary[]> {
  const data = await jsonFetch<{ imports: ImportJobSummary[] }>("/api/admin/imports");
  return Array.isArray(data.imports) ? data.imports : [];
}

export async function fetchAdminAds(): Promise<{
  config: AdsGlobalConfig;
  slots: AdSlotConfig[];
  sponsors: SponsorItem[];
}> {
  const data = await jsonFetch<{
    config: AdsGlobalConfig;
    slots: AdSlotConfig[];
    sponsors: SponsorItem[];
  }>("/api/admin/ads");
  return {
    config: data.config,
    slots: Array.isArray(data.slots) ? data.slots : [],
    sponsors: Array.isArray(data.sponsors) ? data.sponsors : [],
  };
}

export async function saveAdminAdSlot(slot: AdSlotConfig): Promise<AdSlotConfig> {
  const data = await jsonFetch<{ slot: AdSlotConfig }>(`/api/admin/ads/slots/${encodeURIComponent(slot.id)}`, {
    method: "PUT",
    body: JSON.stringify(slot),
  });
  return data.slot;
}

export async function createAdminSponsor(sp: Omit<SponsorItem, "id" | "activeFrom">): Promise<SponsorItem> {
  const data = await jsonFetch<{ sponsor: SponsorItem }>("/api/admin/ads/sponsors", {
    method: "POST",
    body: JSON.stringify(sp),
  });
  return data.sponsor;
}

export async function updateAdminSponsor(sp: SponsorItem): Promise<SponsorItem> {
  const data = await jsonFetch<{ sponsor: SponsorItem }>(`/api/admin/ads/sponsors/${encodeURIComponent(sp.id)}`, {
    method: "PUT",
    body: JSON.stringify(sp),
  });
  return data.sponsor;
}

export async function deleteAdminSponsor(id: string): Promise<void> {
  await jsonFetch<{ ok: boolean }>(`/api/admin/ads/sponsors/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function fetchAdminPolicies(): Promise<PolicyDocument[]> {
  const data = await jsonFetch<{ policies: PolicyDocument[] }>("/api/admin/policies");
  return Array.isArray(data.policies) ? data.policies : [];
}

export async function saveAdminPolicy(doc: PolicyDocument): Promise<PolicyDocument> {
  const data = await jsonFetch<{ policy: PolicyDocument }>(`/api/admin/policies/${encodeURIComponent(doc.kind)}`, {
    method: "PUT",
    body: JSON.stringify(doc),
  });
  return data.policy;
}

export async function fetchAdminAudit(): Promise<AdminAuditLog[]> {
  const data = await jsonFetch<{ logs: AdminAuditLog[] }>("/api/admin/audit");
  return Array.isArray(data.logs) ? data.logs : [];
}
