import type {
  BootstrapPayload,
  EditSnapshot,
  EditSuggestion,
  EnrichedRecipe,
  ImportFlag,
  ImportJob,
  Lang,
  RatingEntry,
  Recipe,
  ReportItem,
  SafetyWarning,
  DuplicateMatch,
  Submission,
  SuggestionItem,
} from "./types";

const BOOTSTRAP_CACHE_KEY = "pd.bootstrap.cache";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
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

export async function startImport(payload: {
  sourceType: "text" | "photo" | "website" | "video";
  rawText?: string;
  url?: string;
  photoDataUrl?: string;
  lang: Lang;
  authorName?: string;
}): Promise<ImportJob> {
  return jsonFetch<ImportJob>("/api/imports", {
    method: "POST",
    body: JSON.stringify(payload),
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
