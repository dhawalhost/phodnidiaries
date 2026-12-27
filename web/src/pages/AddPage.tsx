import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon, type IconName } from "../components/Icon";
import { getImportJob, startImport, submitRecipe } from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t, tx, type StringKey } from "../lib/i18n";
import { calculateRecipeNutrition, fmtNutrient } from "../lib/recipe-math";
import type { ImportJob, Lang, Recipe, Unit } from "../lib/types";

const SAMPLE_EN = `Quick Rajma Masala
Serves 4
Ingredients:
- 1 cup rajma
- 2 medium onions
- 2 medium tomatoes
- some oil
- salt to taste
- 1 tsp jeera
- 1/2 tsp turmeric
Steps:
1. Soak rajma overnight and boil hard for 10 min before pressure cooking for 5 whistles.
2. Heat oil and let jeera splutter.
3. Add onions and cook until translucent, 4 min.
4. Add tomatoes and simmer 6 min until oil separates.`;

const SAMPLE_HI = `घर जैसा दाल तड़का
Serves 4
Ingredients:
- 1 cup toor dal
- 1 medium onion
- 2 medium tomatoes
- थोड़ा तेल
- नमक स्वादानुसार
- 1 tsp jeera
Steps:
1. दाल धोकर प्रेशर कुकर में 3 सीटी तक पकाएँ।
2. तेल गरम करें और जीरा चटकाएँ।
3. प्याज़ डालकर 4 मिनट नरम होने तक भूनें।
4. टमाटर डालकर 5 मिनट धीमी आँच पर पकाएँ।`;

const METHODS: { id: "text" | "photo" | "website" | "video" | "json"; label: StringKey; icon: IconName }[] = [
  { id: "text", label: "methodText", icon: "edit" },
  { id: "photo", label: "methodPhoto", icon: "camera" },
  { id: "website", label: "methodWebsite", icon: "link" },
  { id: "video", label: "methodVideo", icon: "video" },
  { id: "json", label: "methodCLI", icon: "sliders" },
];

const STAGES: ImportJob["stage"][] = ["reading", "structuring", "nutrition", "translating"];

type SubProvider = {
  id: "claude" | "chatgpt" | "gemini" | "grok";
  label: string;
  plan: string;
  url: (prompt: string) => string;
};

const SUBSCRIPTION_PROVIDERS: SubProvider[] = [
  {
    id: "claude",
    label: "Claude",
    plan: "Pro / Max / Free",
    url: (p) => (p.length <= 1800 ? `https://claude.ai/new?q=${encodeURIComponent(p)}` : "https://claude.ai/new"),
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    plan: "Plus / Pro / Free",
    url: (p) => (p.length <= 1800 ? `https://chatgpt.com/?q=${encodeURIComponent(p)}` : "https://chatgpt.com/"),
  },
  {
    id: "gemini",
    label: "Gemini",
    plan: "Google AI / Free",
    url: () => "https://gemini.google.com/app",
  },
  {
    id: "grok",
    label: "Grok",
    plan: "SuperGrok / X",
    url: (p) => (p.length <= 1800 ? `https://grok.com/?q=${encodeURIComponent(p)}` : "https://grok.com/"),
  },
];

function extractJsonObject(text: string): boolean {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return false;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

export function AddPage({ lang }: { lang: Lang }) {
  const navigate = useNavigate();
  const { ingMap, mlPer, user, requireAuth, llmConfigured, llmProvider, aiSettings } = useApp();

  const [method, setMethod] = useState<"text" | "photo" | "website" | "video" | "json">("text");
  const [rawText, setRawText] = useState("");
  const [subSource, setSubSource] = useState("");
  const [launchedProvider, setLaunchedProvider] = useState<string | null>(null);
  const [cliPromptCopied, setCliPromptCopied] = useState(false);
  const [url, setUrl] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>();
  const [phase, setPhase] = useState<"input" | "progress" | "preview">("input");
  const [job, setJob] = useState<ImportJob | null>(null);
  const [draft, setDraft] = useState<Recipe | null>(null);
  const [previewLang, setPreviewLang] = useState<Lang>(lang);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPreviewLang(lang);
  }, [lang]);

  useEffect(() => {
    if (phase !== "progress" || !job?.id) return;
    if (job.stage === "done" || job.stage === "error") return;
    const timer = setInterval(async () => {
      try {
        const next = await getImportJob(job.id);
        setJob(next);
        if (next.stage === "done" && next.recipe) {
          setDraft(next.recipe);
          setPhase("preview");
        } else if (next.stage === "error") {
          // The server sends the reason in both languages; show the reader's.
          setError(tx(lang, next.stageMessage) || next.error || t(lang, "importFailed"));
          setPhase("input");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to poll import job");
        setPhase("input");
      }
    }, 320);
    return () => clearInterval(timer);
  }, [phase, job?.id, job?.stage]);

  const liveNutrition = useMemo(() => {
    if (!draft) return null;
    return calculateRecipeNutrition(draft, ingMap, mlPer);
  }, [draft, ingMap, mlPer]);

  const activeEngineLabel =
    aiSettings.mode === "byok"
      ? `BYOK · ${aiSettings.provider}${aiSettings.model ? ` (${aiSettings.model})` : ""}`
      : aiSettings.mode === "cli"
        ? `Subscription CLI · ${aiSettings.cli}${aiSettings.bridgeToken?.trim() ? " (bridge)" : ""}`
        : llmConfigured
          ? `Server AI · ${llmProvider}`
          : "Local parser";

  async function runImport(overrideRawText?: string) {
    if (!requireAuth()) return;
    setError(null);
    setPhase("progress");
    try {
      const created = await startImport({
        sourceType: method,
        rawText: overrideRawText ?? rawText,
        url,
        photoDataUrl,
        lang,
        authorName: user?.displayName ?? "",
        aiSettings,
      });
      setJob(created);
      if (created.stage === "done" && created.recipe) {
        setDraft(created.recipe);
        setPhase("preview");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start import");
      setPhase("input");
    }
  }

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    await runImport();
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPhotoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit() {
    if (!draft || !job) return;
    if (!requireAuth()) return;
    setSubmitting(true);
    setError(null);
    try {
      await submitRecipe({
        recipe: draft,
        authorId: user?.id ?? "",
        authorName: user?.displayName ?? "",
        safetyWarnings: job.safetyWarnings ?? [],
        duplicates: job.duplicates ?? [],
        flags: job.flags ?? [],
      });
      navigate(href(lang, "/profile?tab=submissions"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submit failed");
    } finally {
      setSubmitting(false);
    }
  }

  function buildSubscriptionPrompt() {
    return `Convert this recipe into STRICT JSON ONLY (no markdown prose) matching {"title":{"en":"","hi":""},"description":{"en":"","hi":""},"region":{"en":"Indian Home Cooking","hi":"भारतीय घरेलू रसोई"},"baseServings":2,"prepMin":10,"cookMin":15,"difficulty":1,"utensils":[{"en":"","hi":""}],"beforeYouStart":[{"en":"","hi":""}],"groups":[{"name":{"en":"Ingredients","hi":"सामग्री"},"items":[{"rawName":"","qty":1,"unit":"tsp","flagged":false}]}],"steps":[{"text":{"en":"","hi":""},"look":{"en":"","hi":""},"fixes":[{"en":"","hi":""}],"timerSec":0}]}. Keep all quantities faithful; flag vague amounts (flagged:true). Recipe:\n${subSource.trim() || SAMPLE_EN}`;
  }

  function launchProvider(provider: SubProvider) {
    setError(null);
    const prompt = buildSubscriptionPrompt();
    // Open tab synchronously inside the click handler so mobile Safari / Chrome popup blockers allow it.
    window.open(provider.url(prompt), "_blank", "noopener,noreferrer");
    setLaunchedProvider(provider.label);
    void navigator.clipboard?.writeText(prompt).catch(() => undefined);
  }

  async function copyCLIPrompt() {
    const prompt = buildSubscriptionPrompt();
    try {
      await navigator.clipboard.writeText(prompt);
      setCliPromptCopied(true);
      setLaunchedProvider(null);
      setTimeout(() => setCliPromptCopied(false), 3500);
    } catch {
      setError("Could not copy to clipboard — please allow clipboard access.");
    }
  }

  async function pasteAndImport() {
    setError(null);
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      setError(t(lang, "clipboardReadErr"));
      return;
    }
    if (!extractJsonObject(text)) {
      setError(t(lang, "clipboardNotJson"));
      return;
    }
    setRawText(text);
    await runImport(text);
  }

  const jsonReady = useMemo(() => extractJsonObject(rawText), [rawText]);

  const EngineCard = (
    <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
        {t(lang, "importEngine")}
      </p>
      <div className="mt-2.5 flex items-start justify-between gap-3">
        <p className="font-display text-xl leading-snug text-ink">{activeEngineLabel}</p>
        <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-leaf" aria-hidden="true" />
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        {aiSettings.mode === "byok"
          ? t(lang, "engineByokNote")
          : aiSettings.mode === "cli"
            ? t(lang, "engineCliNote")
            : t(lang, "engineServerNote")}
      </p>
      <Link
        to={href(lang, "/profile")}
        className="mt-4 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.08em] text-chilli underline underline-offset-4 hover:text-chilli-dark"
      >
        {t(lang, aiSettings.mode === "cli" ? "connectorsTitle" : "configureAI")}
        <Icon name="chevron-right" size={14} />
      </Link>
    </div>
  );

  if (phase === "progress" && job) {
    const activeIdx = Math.max(0, STAGES.indexOf(job.stage));
    return (
      <div className="pt-8 pb-12 lg:grid lg:grid-cols-12 lg:gap-12">
        <aside className="hidden min-w-0 lg:col-span-4 lg:block">
          <div className="sticky top-20 space-y-5">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
              {t(lang, "kitchenStudio")}
            </p>
            <h2 className="font-display text-4xl leading-[1.08] tracking-tight text-ink">
              {t(lang, "structuringYourRecipe")}
            </h2>
            {EngineCard}
          </div>
        </aside>

        <section className="mx-auto min-w-0 max-w-xl lg:col-span-8 lg:mx-0 lg:max-w-none">
          <div className="rounded-[var(--radius-panel)] border border-line bg-paper p-6 sm:p-10">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-turmeric/40 bg-turmeric-soft text-chilli">
              <Icon name="pot" size={28} />
            </div>
            <h1 className="mt-5 font-display text-3xl leading-tight tracking-tight text-ink sm:text-4xl">
              {tx(lang, job.stageMessage)}
            </h1>
            <p className="mt-2 text-sm text-ink-soft">
              {t(lang, "importingSub")}
            </p>

            <ol className="mt-8 divide-y divide-line border-t border-b border-line">
              {STAGES.map((st, idx) => {
                const done = idx < activeIdx;
                const current = idx === activeIdx;
                return (
                  <li
                    key={st}
                    className={`flex items-center gap-4 py-4 transition-colors ${
                      current ? "text-ink" : done ? "text-leaf" : "text-ink-soft"
                    }`}
                  >
                    <span
                      className={`font-mono-num flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                        current
                          ? "border-chilli bg-chilli-soft text-chilli"
                          : done
                            ? "border-leaf bg-leaf-soft text-leaf"
                            : "border-line bg-cream text-ink-soft"
                      }`}
                    >
                      {done ? <Icon name="check" size={14} /> : `0${idx + 1}`}
                    </span>
                    <span className={`text-base ${current ? "font-semibold" : ""}`}>
                      {t(lang, `stage_${st}` as StringKey)}
                    </span>
                    {current && (
                      <span className="ml-auto text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-chilli">
                        Active
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </div>
    );
  }

  if (phase === "preview" && draft && job) {
    const safetyWarnings = job.safetyWarnings ?? [];
    const duplicates = job.duplicates ?? [];
    const flags = job.flags ?? [];
    const firstGroup = draft.groups?.[0];
    const ingItems = firstGroup?.items ?? [];
    const steps = draft.steps ?? [];

    return (
      <div className="pt-6 pb-12 lg:grid lg:grid-cols-12 lg:gap-12">
        <aside className="mb-6 min-w-0 lg:col-span-4 lg:mb-0">
          <div className="space-y-4 lg:sticky lg:top-20">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
              {t(lang, "editorialReview")}
            </p>
            <h1 className="font-display text-3xl leading-[1.08] tracking-tight text-ink sm:text-4xl">
              {t(lang, "reviewTitle")}
            </h1>
            <p className="text-sm leading-relaxed text-ink-soft">{t(lang, "highlightedNote")}</p>

            <div className="flex items-center justify-between rounded-[var(--radius-card)] border border-line bg-paper p-3.5">
              <span className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft">
                {t(lang, "previewScript")}
              </span>
              <div className="flex rounded-full border border-line bg-cream p-0.5 text-xs font-semibold">
                {(["en", "hi"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setPreviewLang(l)}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      previewLang === l ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    {l === "en" ? "EN" : "हिं"}
                  </button>
                ))}
              </div>
            </div>

            {liveNutrition && (
              <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  Live Estimate · {t(lang, "perPerson")}
                </p>
                {liveNutrition.pending ? (
                  <span className="mt-2 inline-block rounded-full bg-turmeric-soft px-3 py-1 text-xs font-semibold text-ink">
                    {t(lang, "nutritionPending")}
                  </span>
                ) : (
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-mono-num text-3xl font-semibold text-ink">
                      {fmtNutrient("kcal", liveNutrition.perServing.kcal)}
                    </span>
                    <span className="text-sm text-ink-soft">kcal</span>
                  </div>
                )}
                <p className="mt-2 font-mono-num text-xs text-ink-soft">
                  {job.modelUsed} · {job.costUsd > 0 ? `$${job.costUsd.toFixed(4)}` : "$0 local"}
                </p>
              </div>
            )}

            {job.note && (
              <p className="rounded-[var(--radius-card)] border border-line bg-paper px-4 py-3 text-xs leading-relaxed text-ink-soft">
                {job.note}
              </p>
            )}

            <div className="hidden gap-3 pt-2 lg:flex">
              <button
                type="button"
                onClick={() => {
                  setPhase("input");
                  setJob(null);
                  setDraft(null);
                }}
                className="press-tactile h-12 flex-1 rounded-full border border-line bg-paper text-sm font-semibold text-ink hover:border-ink"
              >
                {t(lang, "startOver")}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="press-tactile h-12 flex-[1.6] rounded-full bg-chilli text-sm font-semibold text-paper hover:bg-chilli-dark disabled:opacity-60"
              >
                {t(lang, "submitForReview")}
              </button>
            </div>
          </div>
        </aside>

        <section className="min-w-0 space-y-6 lg:col-span-8">
          {safetyWarnings.length > 0 && (
            <div className="rounded-[var(--radius-card)] border border-chilli bg-chilli-soft p-5">
              <p className="flex items-center gap-2 font-semibold text-chilli">
                <Icon name="alert" size={18} />
                {t(lang, "safetyCheckTitle")}
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink">
                {safetyWarnings.map((w) => (
                  <li key={w.code}>{tx(lang, w.message)}</li>
                ))}
              </ul>
            </div>
          )}

          {duplicates.length > 0 && (
            <div className="rounded-[var(--radius-card)] border border-turmeric bg-turmeric-soft p-5 text-sm">
              <p className="font-semibold text-ink">{t(lang, "duplicateCheckTitle")}</p>
              {duplicates.map((d) => (
                <p key={d.slug} className="mt-1 text-ink-soft">
                  Looks like <strong className="text-ink">{tx(lang, d.title)}</strong> by {d.author} (
                  <span className="font-mono-num">{Math.round(d.similarity * 100)}%</span> match)
                </p>
              ))}
            </div>
          )}

          {flags.length > 0 && (
            <div className="rounded-[var(--radius-card)] border border-turmeric/60 bg-turmeric-soft p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink">
                {t(lang, "assumptionsToVerify")}
              </p>
              <ul className="mt-2 space-y-1.5 text-sm text-ink">
                {flags.map((f, idx) => (
                  <li key={idx}>
                    <span className="font-semibold">{f.original}:</span>{" "}
                    <span className="text-ink-soft">{f.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block">
                <span className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  Title ({previewLang.toUpperCase()})
                </span>
                <input
                  type="text"
                  value={draft.title?.[previewLang] ?? draft.title?.en ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, title: { ...draft.title, [previewLang]: e.target.value } })
                  }
                  className="mt-1.5 h-12 w-full rounded-xl border border-line bg-cream/60 px-3.5 font-display text-2xl text-ink outline-none focus:border-chilli focus:bg-paper"
                />
              </label>
              <label className="block">
                <span className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  {t(lang, "cookingFor")}
                </span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={draft.baseServings}
                  onChange={(e) =>
                    setDraft({ ...draft, baseServings: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="font-mono-num mt-1.5 h-12 w-24 rounded-xl border border-line bg-cream/60 px-2 text-center text-base font-semibold text-ink outline-none focus:border-chilli focus:bg-paper"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between border-b border-line pb-2.5">
              <h2 className="font-display text-2xl text-ink">{t(lang, "ingredients")}</h2>
              <span className="font-mono-num text-xs text-ink-soft">
                {ingItems.length} items
              </span>
            </div>
            <ul className="mt-3 space-y-2">
              {ingItems.map((item, idx) => {
                const ing = ingMap[item.ing];
                return (
                  <li
                    key={idx}
                    className={`rounded-xl border p-3 transition-colors ${
                      item.flagged
                        ? "border-turmeric bg-turmeric-soft"
                        : "border-line bg-paper"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="number"
                        step="0.25"
                        min="0.25"
                        value={item.qty}
                        onChange={(e) => {
                          if (!firstGroup) return;
                          const val = Number(e.target.value) || 0.25;
                          const items = ingItems.map((it, k) =>
                            k === idx ? { ...it, qty: val, flagged: false } : it,
                          );
                          setDraft({ ...draft, groups: [{ ...firstGroup, items }] });
                        }}
                        className="font-mono-num h-10 w-18 rounded-lg border border-line bg-paper px-2 text-center text-sm font-semibold outline-none focus:border-chilli"
                      />
                      <select
                        value={item.unit}
                        onChange={(e) => {
                          if (!firstGroup) return;
                          const items = ingItems.map((it, k) =>
                            k === idx ? { ...it, unit: e.target.value as Unit, flagged: false } : it,
                          );
                          setDraft({ ...draft, groups: [{ ...firstGroup, items }] });
                        }}
                        className="h-10 rounded-lg border border-line bg-paper px-2 text-sm outline-none focus:border-chilli"
                      >
                        {["tsp", "tbsp", "cup", "katori", "g", "ml", "piece", "clove", "inch", "pinch", "leaves"].map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                        {ing ? tx(previewLang, ing.name) : item.rawName || item.ing}
                      </span>
                      {item.flagged && (
                        <span className="shrink-0 text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-ink">
                          Check
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <div className="flex items-baseline justify-between border-b border-line pb-2.5">
              <h2 className="font-display text-2xl text-ink">{t(lang, "steps")}</h2>
              <span className="font-mono-num text-xs text-ink-soft">{steps.length} steps</span>
            </div>
            <ol className="mt-3 space-y-3">
              {steps.map((s, idx) => (
                <li key={idx} className="rounded-[var(--radius-card)] border border-line bg-paper p-4">
                  <div className="flex gap-3">
                    <span className="font-mono-num pt-1 text-lg font-semibold text-chilli/70">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <textarea
                        rows={2}
                        value={s.text?.[previewLang] ?? s.text?.en ?? ""}
                        onChange={(e) => {
                          const nextSteps = steps.map((st, k) =>
                            k === idx ? { ...st, text: { ...st.text, [previewLang]: e.target.value } } : st,
                          );
                          setDraft({ ...draft, steps: nextSteps });
                        }}
                        className="w-full resize-y bg-transparent text-[0.98rem] leading-relaxed text-ink outline-none"
                      />
                      {s.look && (
                        <p className="mt-2 rounded-lg bg-leaf-soft px-3 py-1.5 text-xs text-leaf">
                          <span className="font-semibold">{t(lang, "shouldLookLike")}</span>{" "}
                          {tx(previewLang, s.look)}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {error && (
            <p className="rounded-xl border border-chilli bg-chilli-soft p-3.5 text-sm text-chilli">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-2 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setPhase("input");
                setJob(null);
                setDraft(null);
              }}
              className="press-tactile h-12 flex-1 rounded-full border border-line bg-paper text-sm font-semibold"
            >
              {t(lang, "startOver")}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="press-tactile h-12 flex-[2] rounded-full bg-chilli text-sm font-semibold text-paper disabled:opacity-60"
            >
              {t(lang, "submitForReview")}
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="pt-6 pb-12 lg:grid lg:grid-cols-12 lg:gap-12">
      <aside className="reveal min-w-0 lg:col-span-4">
        <div className="space-y-6 lg:sticky lg:top-20">
          <div>
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
              {t(lang, "kitchenStudio")}
            </p>
            <h1 className="mt-2 font-display text-4xl leading-[1.06] tracking-tight text-ink sm:text-[2.75rem]">
              {t(lang, "addTitle")}
            </h1>
            <p className="mt-2.5 max-w-sm text-[0.98rem] leading-relaxed text-ink-soft">
              {t(lang, "addSubtitle")}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1 lg:gap-1.5">
            {METHODS.map((m) => {
              const active = method === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`press-tactile flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                    active
                      ? "border-chilli bg-chilli-soft text-chilli"
                      : "border-line bg-paper text-ink hover:border-line-strong"
                  }`}
                >
                  <Icon name={m.icon} size={18} className="shrink-0" />
                  <span className="truncate text-sm font-semibold">{t(lang, m.label)}</span>
                  {active && <span className="ml-auto hidden h-1.5 w-1.5 rounded-full bg-chilli lg:block" />}
                </button>
              );
            })}
          </div>

          <div className="hidden lg:block">{EngineCard}</div>
        </div>
      </aside>

      <section className="reveal reveal-delay-1 mt-6 min-w-0 lg:col-span-8 lg:mt-0">
        <form
          onSubmit={(e) => void handleStart(e)}
          className="rounded-[var(--radius-panel)] border border-line bg-paper p-5 sm:p-8"
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
            <h2 className="font-display text-2xl text-ink">
              {t(lang, METHODS.find((m) => m.id === method)?.label ?? "methodText")}
            </h2>
            {(method === "text" || method === "json") && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => (method === "json" ? setSubSource(SAMPLE_EN) : setRawText(SAMPLE_EN))}
                  className="rounded-full border border-line bg-cream px-3 py-1 text-xs font-semibold text-ink hover:border-ink"
                >
                  {t(lang, "loadSampleEN")}
                </button>
                <button
                  type="button"
                  onClick={() => (method === "json" ? setSubSource(SAMPLE_HI) : setRawText(SAMPLE_HI))}
                  className="rounded-full border border-line bg-cream px-3 py-1 text-xs font-semibold text-ink hover:border-ink"
                >
                  {t(lang, "loadSampleHI")}
                </button>
              </div>
            )}
          </div>

          {method === "text" && (
            <label className="block">
              <span className="mb-2 block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                {t(lang, "pasteNotesLabel")}
              </span>
              <textarea
                rows={12}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={"My Mother's Dal\nServes 4\nIngredients:\n- 1 cup toor dal\n- some oil\n- salt to taste\nSteps:\n1. Pressure cook 3 whistles..."}
                className="w-full rounded-2xl border border-line bg-cream/40 p-4 text-[0.98rem] leading-relaxed text-ink outline-none transition-colors focus:border-chilli focus:bg-paper"
              />
            </label>
          )}

          {method === "photo" && (
            <div className="rounded-2xl border border-dashed border-line-strong bg-cream/40 p-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-line bg-paper text-ink-soft">
                <Icon name="camera" size={22} />
              </div>
              <p className="mt-3 text-sm font-medium text-ink">{t(lang, "photoUploadTitle")}</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-soft">{t(lang, "photoNoOcrNote")}</p>
              <label className="press-tactile mt-5 inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink bg-paper px-5 py-2.5 text-sm font-semibold text-ink hover:bg-cream">
                <span>{t(lang, "chooseImage")}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>
              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt={t(lang, "photoUploadTitle")}
                  className="mx-auto mt-5 max-h-64 rounded-xl border border-line"
                />
              )}
              <label className="mt-6 block text-left">
                <span className="mb-1.5 block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, "photoTextLabel")}
                </span>
                <textarea
                  rows={8}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  className="w-full rounded-2xl border border-line bg-paper p-4 text-sm leading-relaxed text-ink outline-none focus:border-chilli"
                />
              </label>
            </div>
          )}

          {(method === "website" || method === "video") && (
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, method === "website" ? "recipeUrl" : "videoUrl")}
                </span>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={
                    method === "website"
                      ? "https://example.com/dal-tadka-recipe"
                      : "https://youtube.com/watch?v=..."
                  }
                  className="h-12 w-full rounded-xl border border-line bg-cream/40 px-4 text-sm text-ink outline-none focus:border-chilli focus:bg-paper"
                />
              </label>
              {method === "video" && (
                <p className="rounded-xl border border-turmeric/40 bg-turmeric-soft px-4 py-2.5 text-xs leading-relaxed text-ink">
                  {t(lang, "videoNeedsTextNote")} {t(lang, "instagramHint")}
                </p>
              )}
              <label className="block">
                <span className="mb-1.5 block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, "optionalTextOrCaption")}
                </span>
                <textarea
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste recipe text or reel caption here"
                  className="w-full rounded-2xl border border-line bg-cream/40 p-4 text-sm leading-relaxed text-ink outline-none focus:border-chilli focus:bg-paper"
                />
              </label>
            </div>
          )}

          {method === "json" && (
            <div className="space-y-6">
              {/* Step 01: Rough recipe input */}
              <div className="space-y-2">
                <label htmlFor="sub-source-input" className="block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, "subStep1")}
                </label>
                <textarea
                  id="sub-source-input"
                  rows={5}
                  value={subSource}
                  onChange={(e) => setSubSource(e.target.value)}
                  placeholder={"My Mother's Dal\nServes 4\nIngredients:\n- 1 cup toor dal\n- some oil\n- salt to taste\nSteps:\n1. Pressure cook 3 whistles..."}
                  className="w-full rounded-2xl border border-line bg-cream/40 p-4 text-sm leading-relaxed text-ink outline-none transition-colors focus:border-chilli focus:bg-paper"
                />
              </div>

              {/* Step 02: Launch subscribed AI */}
              <div className="space-y-3 border-t border-line pt-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    {t(lang, "subStep2")}
                  </p>
                  <button
                    type="button"
                    onClick={() => void copyCLIPrompt()}
                    className="text-xs font-semibold text-chilli underline underline-offset-4 hover:text-chilli-dark"
                  >
                    {t(lang, "copyPromptBtn")}
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-ink-soft">{t(lang, "subStep2Hint")}</p>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {SUBSCRIPTION_PROVIDERS.map((provider) => (
                    <button
                      key={provider.id}
                      type="button"
                      onClick={() => launchProvider(provider)}
                      className="press-tactile flex flex-col items-start rounded-xl border border-line-strong bg-cream/60 px-3.5 py-3 text-left transition-colors hover:border-chilli hover:bg-chilli-soft/50"
                    >
                      <span className="flex w-full items-center justify-between gap-1 text-sm font-semibold text-ink">
                        {provider.label}
                        <Icon name="chevron-right" size={14} className="text-ink-soft" />
                      </span>
                      <span className="mt-0.5 text-[0.7rem] text-ink-soft">{provider.plan}</span>
                    </button>
                  ))}
                </div>

                {launchedProvider && (
                  <p className="rounded-xl border border-leaf/30 bg-leaf-soft px-4 py-2.5 text-xs leading-relaxed font-medium text-leaf">
                    {t(lang, "subOpenedNotice").replace("{provider}", launchedProvider)}
                  </p>
                )}
                {cliPromptCopied && (
                  <p className="rounded-xl border border-leaf/30 bg-leaf-soft px-4 py-2.5 text-xs font-medium text-leaf">
                    {t(lang, "promptCopied")}
                  </p>
                )}
              </div>

              {/* Step 03: Paste JSON reply */}
              <div className="space-y-2.5 border-t border-line pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="sub-json-input" className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    {t(lang, "subStep3")}
                  </label>
                  <div className="flex items-center gap-2">
                    {jsonReady && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-leaf/30 bg-leaf-soft px-2.5 py-0.5 text-[0.7rem] font-semibold text-leaf">
                        <Icon name="check" size={12} />
                        {t(lang, "jsonReadyBadge")}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void pasteAndImport()}
                      className="press-tactile h-9 shrink-0 rounded-full border border-ink bg-paper px-3.5 text-xs font-semibold text-ink hover:bg-ink hover:text-paper"
                    >
                      {t(lang, "pasteAndImportBtn")}
                    </button>
                  </div>
                </div>
                <textarea
                  id="sub-json-input"
                  rows={8}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={'{"title":{"en":"...","hi":"..."},"baseServings":2,"groups":[...],"steps":[...]}'}
                  className="font-mono-num w-full rounded-2xl border border-line bg-cream/40 p-4 text-xs leading-relaxed text-ink outline-none focus:border-chilli focus:bg-paper"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="mt-4 rounded-xl border border-chilli bg-chilli-soft px-4 py-3 text-sm text-chilli">
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-ink-soft">
              {t(lang, "nothingPublishedUntilReview")}
            </p>
            <button
              type="submit"
              className="press-tactile h-13 w-full shrink-0 rounded-full bg-chilli px-8 text-[0.98rem] font-semibold text-paper hover:bg-chilli-dark sm:w-auto"
            >
              {t(lang, "startImportBtn")}
            </button>
          </div>
        </form>

        <div className="mt-5 lg:hidden">{EngineCard}</div>
      </section>
    </div>
  );
}
