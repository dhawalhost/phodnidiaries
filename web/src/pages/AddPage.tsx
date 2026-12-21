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

export function AddPage({ lang }: { lang: Lang }) {
  const navigate = useNavigate();
  const { ingMap, mlPer, user, requireAuth, llmConfigured, llmProvider, aiSettings } = useApp();

  const [method, setMethod] = useState<"text" | "photo" | "website" | "video" | "json">("text");
  const [rawText, setRawText] = useState("");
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
          setError(next.error || "Import failed");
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

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!requireAuth()) return;
    setError(null);
    setPhase("progress");
    try {
      const created = await startImport({
        sourceType: method,
        rawText,
        url,
        photoDataUrl,
        lang,
        authorName: user.name,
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
        authorId: user.id,
        authorName: user.name,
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

  if (phase === "progress" && job) {
    const activeIdx = Math.max(0, STAGES.indexOf(job.stage));
    return (
      <div className="px-4 pt-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-turmeric-soft text-chilli">
          <Icon name="pot" size={32} />
        </div>
        <h1 className="mt-4 font-display text-3xl">{tx(lang, job.stageMessage)}</h1>
        <ul className="mt-6 space-y-2 text-left">
          {STAGES.map((st, idx) => {
            const done = idx < activeIdx;
            const current = idx === activeIdx;
            return (
              <li
                key={st}
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
                  current
                    ? "border-turmeric bg-turmeric-soft font-bold"
                    : done
                      ? "border-leaf bg-leaf-soft text-leaf"
                      : "border-line bg-paper text-ink-soft"
                }`}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full border border-current text-xs">
                  {done ? "✓" : idx + 1}
                </span>
                <span>{t(lang, `stage_${st}` as StringKey)}</span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (phase === "preview" && draft && job) {
    return (
      <div className="px-4 pt-5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl">{t(lang, "reviewTitle")}</h1>
          <div className="flex rounded-full border border-line bg-paper p-0.5 text-xs font-semibold">
            {(["en", "hi"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setPreviewLang(l)}
                className={`rounded-full px-2.5 py-1 ${previewLang === l ? "bg-ink text-cream" : ""}`}
              >
                {l === "en" ? "EN" : "हिं"}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-sm text-ink-soft">{t(lang, "highlightedNote")}</p>
        {job.note && (
          <p className="mt-2 rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink-soft">{job.note}</p>
        )}
        <p className="mt-1 text-xs text-ink-soft">
          Engine: {job.modelUsed} {job.costUsd > 0 ? `· $${job.costUsd.toFixed(4)}` : "· $0 (local)"}
        </p>

        {/* Safety warnings */}
        {job.safetyWarnings.length > 0 && (
          <div className="mt-4 rounded-2xl border border-chilli bg-chilli-soft p-3">
            <p className="flex items-center gap-1.5 font-bold text-chilli">
              <Icon name="alert" size={18} />
              {t(lang, "safetyCheckTitle")}
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
              {job.safetyWarnings.map((w) => (
                <li key={w.code}>{tx(lang, w.message)}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Duplicate warning */}
        {job.duplicates.length > 0 && (
          <div className="mt-3 rounded-2xl border border-turmeric bg-turmeric-soft p-3 text-sm">
            <p className="font-bold">{t(lang, "duplicateCheckTitle")}</p>
            {job.duplicates.map((d) => (
              <p key={d.slug} className="mt-0.5">
                Looks like <strong>{tx(lang, d.title)}</strong> by {d.author} ({Math.round(d.similarity * 100)}% match)
              </p>
            ))}
          </div>
        )}

        {/* Yellow AI guess flags */}
        {job.flags.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {job.flags.map((f, idx) => (
              <li
                key={idx}
                className="rounded-xl border border-turmeric bg-turmeric-soft px-3 py-2 text-sm"
              >
                <span className="font-bold">{f.original}: </span>
                <span>{f.reason}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Inline Editable Title & Servings */}
        <div className="mt-4 space-y-3 rounded-2xl border border-line bg-paper p-4">
          <label className="block">
            <span className="text-xs font-bold uppercase text-ink-soft">Title ({previewLang.toUpperCase()})</span>
            <input
              type="text"
              value={draft.title[previewLang]}
              onChange={(e) =>
                setDraft({ ...draft, title: { ...draft.title, [previewLang]: e.target.value } })
              }
              className="mt-1 h-11 w-full rounded-xl border border-line px-3 font-semibold"
            />
          </label>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              {t(lang, "cookingFor")}
              <input
                type="number"
                min={1}
                max={20}
                value={draft.baseServings}
                onChange={(e) => setDraft({ ...draft, baseServings: Math.max(1, Number(e.target.value) || 1) })}
                className="h-10 w-20 rounded-xl border border-line px-2 text-center"
              />
            </label>
            {liveNutrition && (
              <div className="text-right">
                {liveNutrition.pending ? (
                  <span className="rounded-full bg-turmeric-soft px-2.5 py-1 text-xs font-bold">
                    {t(lang, "nutritionPending")}
                  </span>
                ) : (
                  <span className="font-bold text-leaf tabular-nums">
                    {fmtNutrient("kcal", liveNutrition.perServing.kcal)} kcal / {t(lang, "perPerson")}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Inline Editable Ingredients */}
        <h2 className="mt-5 text-lg font-bold">{t(lang, "ingredients")}</h2>
        <ul className="mt-2 space-y-2">
          {draft.groups[0]?.items.map((item, idx) => {
            const ing = ingMap[item.ing];
            return (
              <li
                key={idx}
                className={`rounded-xl border p-2.5 ${
                  item.flagged ? "border-turmeric bg-turmeric-soft" : "border-line bg-paper"
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    value={item.qty}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0.25;
                      const items = draft.groups[0].items.map((it, k) =>
                        k === idx ? { ...it, qty: val, flagged: false } : it,
                      );
                      setDraft({ ...draft, groups: [{ ...draft.groups[0], items }] });
                    }}
                    className="h-9 w-16 rounded-lg border border-line bg-paper px-2 text-center text-sm font-bold"
                  />
                  <select
                    value={item.unit}
                    onChange={(e) => {
                      const items = draft.groups[0].items.map((it, k) =>
                        k === idx ? { ...it, unit: e.target.value as Unit, flagged: false } : it,
                      );
                      setDraft({ ...draft, groups: [{ ...draft.groups[0], items }] });
                    }}
                    className="h-9 rounded-lg border border-line bg-paper px-1.5 text-sm"
                  >
                    {["tsp", "tbsp", "cup", "katori", "g", "ml", "piece", "clove", "inch", "pinch"].map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {ing ? tx(previewLang, ing.name) : item.rawName || item.ing}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Inline Editable Steps */}
        <h2 className="mt-5 text-lg font-bold">{t(lang, "steps")}</h2>
        <ol className="mt-2 space-y-2">
          {draft.steps.map((s, idx) => (
            <li key={idx} className="rounded-xl border border-line bg-paper p-2.5">
              <textarea
                rows={2}
                value={s.text[previewLang]}
                onChange={(e) => {
                  const steps = draft.steps.map((st, k) =>
                    k === idx ? { ...st, text: { ...st.text, [previewLang]: e.target.value } } : st,
                  );
                  setDraft({ ...draft, steps });
                }}
                className="w-full bg-transparent text-sm outline-none"
              />
              {s.look && (
                <p className="mt-1 rounded-lg bg-leaf-soft px-2 py-1 text-xs text-leaf">
                  {t(lang, "shouldLookLike")} {tx(previewLang, s.look)}
                </p>
              )}
            </li>
          ))}
        </ol>

        {error && <p className="mt-3 rounded-xl bg-chilli-soft p-3 text-sm text-chilli">{error}</p>}

        <div className="mt-6 flex gap-3 pb-4">
          <button
            type="button"
            onClick={() => {
              setPhase("input");
              setJob(null);
              setDraft(null);
            }}
            className="h-12 flex-1 rounded-full border border-line bg-paper font-bold"
          >
            {t(lang, "startOver")}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="h-12 flex-[2] rounded-full bg-chilli font-bold text-cream disabled:opacity-60"
          >
            {t(lang, "submitForReview")}
          </button>
        </div>
      </div>
    );
  }

  async function copyCLIPrompt() {
    const prompt = `Convert this recipe into STRICT JSON ONLY matching {"title":{"en":"","hi":""},"description":{"en":"","hi":""},"region":{"en":"Indian Home Cooking","hi":"भारतीय घरेलू रसोई"},"baseServings":2,"prepMin":10,"cookMin":15,"difficulty":1,"utensils":[{"en":"","hi":""}],"beforeYouStart":[{"en":"","hi":""}],"groups":[{"name":{"en":"Ingredients","hi":"सामग्री"},"items":[{"rawName":"","qty":1,"unit":"tsp","flagged":false}]}],"steps":[{"text":{"en":"","hi":""},"look":{"en":"","hi":""},"fixes":[{"en":"","hi":""}],"timerSec":0}]}. Keep all quantities faithful; flag vague amounts (flagged:true). Recipe:\n${rawText || SAMPLE_EN}`;
    try {
      await navigator.clipboard.writeText(prompt);
      setCliPromptCopied(true);
      setTimeout(() => setCliPromptCopied(false), 3500);
    } catch {
      setError("Could not copy to clipboard — please allow clipboard access.");
    }
  }

  return (
    <div className="px-4 pt-5">
      <h1 className="font-display text-3xl">{t(lang, "addTitle")}</h1>
      <p className="mt-1 text-sm text-ink-soft">{t(lang, "addSubtitle")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="inline-block rounded-full bg-turmeric-soft px-3 py-1 text-xs font-semibold">
          {aiSettings.mode === "byok"
            ? `BYOK · ${aiSettings.provider}${aiSettings.model ? ` (${aiSettings.model})` : ""}`
            : aiSettings.mode === "cli"
              ? `Local CLI · ${aiSettings.cli}`
              : llmConfigured
                ? `Live AI enabled (${llmProvider})`
                : "Smart local parser active"}
        </span>
        <Link to={href(lang, "/profile")} className="text-xs font-semibold text-chilli underline">
          {t(lang, "configureAI")}
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {METHODS.map((m) => {
          const active = method === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMethod(m.id)}
              className={`flex h-20 flex-col items-center justify-center gap-1 rounded-[var(--radius-card)] border font-semibold ${
                active ? "border-chilli bg-chilli-soft text-chilli" : "border-line bg-paper text-ink"
              }`}
            >
              <Icon name={m.icon} size={22} />
              <span className="text-sm">{t(lang, m.label)}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={(e) => void handleStart(e)} className="mt-5 space-y-3">
        {method === "text" && (
          <>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_EN)}
                className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold"
              >
                {t(lang, "loadSampleEN")}
              </button>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_HI)}
                className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold"
              >
                {t(lang, "loadSampleHI")}
              </button>
            </div>
            <textarea
              rows={9}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={"My Mother's Dal\nServes 4\nIngredients:\n- 1 cup toor dal\n- some oil\n- salt to taste\nSteps:\n1. Pressure cook 3 whistles..."}
              className="w-full rounded-2xl border border-line bg-paper p-3 text-sm outline-none focus:border-ink"
            />
          </>
        )}

        {method === "photo" && (
          <div className="rounded-2xl border border-dashed border-line bg-paper p-4 text-center">
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="block w-full text-sm"
            />
            {photoDataUrl && (
              <img src={photoDataUrl} alt="Recipe preview" className="mx-auto mt-3 max-h-48 rounded-xl" />
            )}
            <p className="mt-2 text-xs text-ink-soft">
              Upload a cookbook page or handwritten Hindi note (or submit without a file to test the Hindi notebook sample).
            </p>
          </div>
        )}

        {(method === "website" || method === "video") && (
          <>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={
                method === "website"
                  ? "https://example.com/dal-tadka-recipe"
                  : "https://youtube.com/watch?v=..."
              }
              className="h-12 w-full rounded-xl border border-line bg-paper px-3 text-sm"
            />
            {method === "video" && (
              <p className="rounded-xl bg-turmeric-soft px-3 py-2 text-xs">{t(lang, "instagramHint")}</p>
            )}
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Optional: paste recipe text or reel caption here"
              className="w-full rounded-2xl border border-line bg-paper p-3 text-sm"
            />
          </>
        )}

        {method === "json" && (
          <>
            <button
              type="button"
              onClick={() => void copyCLIPrompt()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-ink bg-paper text-sm font-bold"
            >
              {t(lang, "copyPromptBtn")}
            </button>
            {cliPromptCopied && (
              <p className="rounded-xl bg-leaf-soft px-3 py-2 text-xs font-semibold text-leaf">
                {t(lang, "promptCopied")}
              </p>
            )}
            <textarea
              rows={9}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={'Paste the JSON returned by your CLI / Chat here, e.g.:\n{"title":{"en":"...","hi":"..."},"baseServings":2,"groups":[...],"steps":[...]}'}
              className="w-full rounded-2xl border border-line bg-paper p-3 font-mono text-xs outline-none focus:border-ink"
            />
          </>
        )}

        {error && <p className="rounded-xl bg-chilli-soft p-3 text-sm text-chilli">{error}</p>}

        <button
          type="submit"
          className="h-14 w-full rounded-full bg-chilli text-lg font-bold text-cream"
        >
          {t(lang, "startImportBtn")}
        </button>
      </form>
    </div>
  );
}
