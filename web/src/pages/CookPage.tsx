import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { rateRecipe } from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t, tx } from "../lib/i18n";
import { EMPTY_RATINGS, KEYS, useLocalStore } from "../lib/local-store";
import { displayAmount } from "../lib/recipe-math";
import type { Lang, RecipeItem } from "../lib/types";

function mmss(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function beep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.12;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // audio blocked
  }
}

export function CookPage({ lang }: { lang: Lang }) {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const { recipes, ingMap, termById, user, requireAuth, refresh } = useApp();
  const recipe = useMemo(() => recipes.find((r) => r.slug === slug), [recipes, slug]);

  const servings = Math.max(1, Math.min(20, Number(params.get("servings")) || recipe?.baseServings || 2));
  const [i, setI] = useState(0);
  const [finished, setFinished] = useState(false);
  const [awake, setAwake] = useState(false);
  const [whistles, setWhistles] = useState<Record<number, number>>({});
  const [openTerm, setOpenTerm] = useState<string | null>(null);

  const [timer, setTimer] = useState<{
    stepIdx: number;
    left: number;
    endsAt: number | null;
    done: boolean;
  } | null>(null);
  const [ratings, setRatings] = useLocalStore(KEYS.ratings, EMPTY_RATINGS);
  const [note, setNote] = useState("");
  const [ratedOk, setRatedOk] = useState(false);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let active = true;
    async function lock() {
      try {
        const wl = (
          navigator as unknown as {
            wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
          }
        ).wakeLock;
        if (wl) {
          const sentinel = await wl.request("screen");
          if (active) {
            wakeRef.current = sentinel;
            setAwake(true);
          } else {
            void sentinel.release();
          }
        }
      } catch {
        setAwake(false);
      }
    }
    void lock();
    return () => {
      active = false;
      void wakeRef.current?.release();
    };
  }, []);

  useEffect(() => {
    if (!timer || !timer.endsAt || timer.done) return;
    const id = setInterval(() => {
      const left = Math.max(0, Math.ceil((timer.endsAt! - Date.now()) / 1000));
      if (left <= 0) {
        beep();
        setTimer((prev) => (prev ? { ...prev, left: 0, endsAt: null, done: true } : null));
      } else {
        setTimer((prev) => (prev ? { ...prev, left } : null));
      }
    }, 300);
    return () => clearInterval(id);
  }, [timer]);

  // Desktop keyboard shortcuts: Left/Right to step, Space to start/pause timer
  useEffect(() => {
    if (!recipe || finished) return;
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (i === recipe!.steps.length - 1) setFinished(true);
        else {
          setOpenTerm(null);
          setI((prev) => Math.min(recipe!.steps.length - 1, prev + 1));
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setOpenTerm(null);
        setI((prev) => Math.max(0, prev - 1));
      } else if (e.key === " " && recipe!.steps[i]?.timerSec !== undefined) {
        e.preventDefault();
        setTimer((prev) => {
          if (prev && prev.stepIdx === i && !prev.done) {
            return prev.endsAt
              ? { ...prev, endsAt: null, left: Math.max(0, Math.ceil((prev.endsAt - Date.now()) / 1000)) }
              : { ...prev, endsAt: Date.now() + prev.left * 1000 };
          }
          const sec = recipe!.steps[i].timerSec!;
          return { stepIdx: i, left: sec, endsAt: Date.now() + sec * 1000, done: false };
        });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recipe, i, finished]);

  if (!recipe) {
    return (
      <div className="p-8">
        <p className="text-ink-soft">Recipe not found.</p>
        <Link to={href(lang)} className="mt-4 inline-block font-semibold text-chilli underline">
          {t(lang, "navHome")}
        </Link>
      </div>
    );
  }

  const factor = servings / recipe.baseServings;
  const step = recipe.steps[i];
  const last = i === recipe.steps.length - 1;
  const timerHere = timer && timer.stepIdx === i;

  const stepItems: RecipeItem[] = (step?.uses ?? [])
    .map((u) => {
      const [id, gStr] = u.split("#");
      const groups = gStr === undefined ? recipe.groups : [recipe.groups[Number(gStr)]].filter(Boolean);
      for (const grp of groups) {
        const found = grp.items.find((it) => it.ing === id);
        if (found) return found;
      }
      return undefined;
    })
    .filter((x): x is RecipeItem => Boolean(x));

  function startTimer(sec: number) {
    setTimer({ stepIdx: i, left: sec, endsAt: Date.now() + sec * 1000, done: false });
  }

  function pauseResume() {
    setTimer((prev) => {
      if (!prev) return null;
      if (prev.endsAt) {
        return { ...prev, endsAt: null, left: Math.max(0, Math.ceil((prev.endsAt - Date.now()) / 1000)) };
      }
      return { ...prev, endsAt: Date.now() + prev.left * 1000 };
    });
  }

  function goTo(next: number) {
    setOpenTerm(null);
    setI(Math.max(0, Math.min(recipe!.steps.length - 1, next)));
  }

  async function handleRate(stars: number) {
    if (!recipe) return;
    if (!requireAuth()) return;
    setRatings((prev) => ({ ...prev, [recipe.slug]: stars }));
    try {
      await rateRecipe(recipe.slug, {
        userId: user?.id ?? "",
        userName: user?.displayName ?? "",
        stars,
        note,
      });
      setRatedOk(true);
      await refresh();
    } catch {
      setRatedOk(true);
    }
  }

  if (finished) {
    const myRating = ratings[recipe.slug] ?? 0;
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-cream px-6 text-center">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-leaf">
          {lang === "en" ? "Well done" : "शाबाश"}
        </p>
        <p className="mt-2 font-display text-4xl text-ink sm:text-5xl">{tx(lang, recipe.title)}</p>
        <p className="mt-4 text-2xl font-semibold text-ink-soft">{t(lang, "howDidItTurnOut")}</p>
        <div className="mt-5 flex gap-3">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => void handleRate(star)}
              aria-label={`${star} stars`}
              className={`press-tactile text-5xl transition-colors ${
                star <= myRating ? "text-turmeric" : "text-line-strong hover:text-turmeric/60"
              }`}
            >
              ★
            </button>
          ))}
        </div>
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t(lang, "ratingNotePlaceholder")}
          className="mt-5 w-full max-w-md rounded-2xl border border-line bg-paper p-4 text-sm outline-none focus:border-ink"
        />
        {ratedOk && <p className="mt-3 font-semibold text-leaf">{t(lang, "thanksRating")}</p>}
        <Link
          to={href(lang, `/recipe/${recipe.slug}`)}
          className="press-tactile mt-6 flex h-13 w-full max-w-md items-center justify-center rounded-full bg-ink text-base font-bold text-cream hover:bg-chilli"
        >
          {t(lang, "backToRecipe")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      {/* Top Theater Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-cream/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur sm:px-8">
        <div className="min-w-0">
          <p className="truncate font-display text-xl text-ink">{tx(lang, recipe.title)}</p>
          <p className="font-mono-num text-xs text-ink-soft">
            {t(lang, "stepOf").replace("{i}", String(i + 1)).replace("{n}", String(recipe.steps.length))} ·{" "}
            {servings} {t(lang, servings === 1 ? "person" : "people")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 text-xs text-ink-soft lg:flex">
            <span className="keycap">←</span>
            <span className="keycap">→</span>
            <span>{lang === "en" ? "Steps" : "चरण"}</span>
            {step.timerSec !== undefined && (
              <>
                <span className="ml-2 keycap">Space</span>
                <span>{lang === "en" ? "Timer" : "टाइमर"}</span>
              </>
            )}
          </div>
          <Link
            to={href(lang, `/recipe/${recipe.slug}`)}
            aria-label={t(lang, "exitCook")}
            className="press-tactile flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-paper hover:border-ink"
          >
            <Icon name="x" />
          </Link>
        </div>
      </header>

      {/* Progress Hairline */}
      <div className="h-1 bg-line">
        <div
          className="h-full bg-chilli transition-all duration-300"
          style={{ width: `${((i + 1) / recipe.steps.length) * 100}%` }}
        />
      </div>

      {/* Cross-step running timer strip */}
      {timer && !timerHere && (
        <button
          type="button"
          onClick={() => goTo(timer.stepIdx)}
          className={`flex items-center justify-between px-4 py-2.5 text-sm font-bold text-paper sm:px-8 ${
            timer.done ? "bg-chilli" : "bg-ink"
          }`}
        >
          <span>
            {t(lang, "stepOf").replace("{i}", String(timer.stepIdx + 1)).replace("{n}", String(recipe.steps.length))}
          </span>
          <span className="font-mono-num">{timer.done ? t(lang, "timerDone") : mmss(timer.left)}</span>
        </button>
      )}

      {/* Theater Body (3 / 9 split on desktop) */}
      <div className="mx-auto grid w-full max-w-[1400px] flex-1 gap-8 px-4 py-6 sm:px-8 lg:grid-cols-12 lg:py-10">
        {/* Desktop Chapter Rail */}
        <aside className="hidden min-w-0 lg:col-span-3 lg:block">
          <ol className="sticky top-24 space-y-1.5">
            {recipe.steps.map((s, idx) => {
              const active = idx === i;
              const done = idx < i;
              return (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => goTo(idx)}
                    className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                      active
                        ? "bg-paper font-semibold text-ink shadow-xs border border-line"
                        : done
                          ? "text-ink-soft hover:bg-cream-deep/60"
                          : "text-ink-soft/80 hover:bg-cream-deep/60"
                    }`}
                  >
                    <span
                      className={`font-mono-num mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${
                        active
                          ? "bg-chilli text-paper"
                          : done
                            ? "bg-leaf-soft text-leaf"
                            : "bg-cream-deep text-ink-soft"
                      }`}
                    >
                      {done ? "✓" : idx + 1}
                    </span>
                    <span className="line-clamp-2 leading-snug">{tx(lang, s.text)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* Main Theater Stage */}
        <div
          className="flex min-w-0 flex-col justify-between lg:col-span-9"
          onTouchStart={(e) => {
            const touch = e.touches[0];
            if (!touch) return;
            touchStartRef.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            const touch = e.changedTouches[0];
            if (!start || !touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              if (dx < 0) {
                if (last) setFinished(true);
                else goTo(i + 1);
              } else if (i > 0) {
                goTo(i - 1);
              }
            }
          }}
        >
          <div className="max-w-[70ch]">
            <div className="flex items-center justify-between gap-3">
              <span className="font-display text-5xl leading-none text-chilli/80 sm:text-6xl">
                {String(i + 1).padStart(2, "0")}
              </span>
              {i === 0 && (
                <span className="rounded-full border border-line bg-paper px-3 py-1 text-[0.72rem] font-medium text-ink-soft lg:hidden">
                  {t(lang, "swipeHint")}
                </span>
              )}
            </div>

            <p className="mt-4 text-[clamp(1.45rem,2.6vw,2.25rem)] font-medium leading-[1.35] text-ink">
              {tx(lang, step.text)}
            </p>

            {step.safety && (
              <div className="mt-6 flex gap-3 rounded-2xl border border-chilli/30 bg-chilli-soft p-4 text-chilli">
                <Icon name="alert" size={22} className="mt-0.5 shrink-0" />
                <p className="text-base leading-relaxed">
                  <span className="font-bold">{t(lang, "safetyNote")}: </span>
                  {tx(lang, step.safety)}
                </p>
              </div>
            )}

            {stepItems.length > 0 && (
              <div className="mt-6 rounded-2xl border border-line bg-paper p-4 sm:p-5">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  {t(lang, "stepIngredients")}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {stepItems.map((it, idx) => {
                    const ing = ingMap[it.ing];
                    return (
                      <span
                        key={idx}
                        className="inline-flex items-baseline gap-1.5 rounded-full border border-line bg-cream px-3.5 py-1.5 text-sm"
                      >
                        <strong className="font-mono-num font-semibold text-ink">
                          {displayAmount(it, ing, factor, lang).text}
                        </strong>
                        <span className="text-ink-soft">
                          {ing ? tx(lang, ing.name).split(" (")[0] : it.rawName || it.ing}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {step.terms && step.terms.length > 0 && (
              <div className="mt-5">
                <p className="text-xs font-semibold text-ink-soft">{t(lang, "termsInStep")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {step.terms.map((tid) => {
                    const term = termById[tid];
                    if (!term) return null;
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setOpenTerm(openTerm === tid ? null : tid)}
                        className="rounded-full border border-turmeric/50 bg-turmeric-soft px-3.5 py-1.5 text-sm font-semibold underline decoration-dotted underline-offset-4"
                      >
                        {tx(lang, term.word)}
                      </button>
                    );
                  })}
                </div>
                {openTerm && termById[openTerm] && (
                  <p className="mt-2.5 rounded-2xl border border-line bg-paper p-4 text-sm leading-relaxed">
                    <strong className="text-ink">{tx(lang, termById[openTerm].word)}: </strong>
                    <span className="text-ink-soft">{tx(lang, termById[openTerm].meaning)}</span>
                  </p>
                )}
              </div>
            )}

            {step.look && (
              <div className="mt-6 flex gap-3 rounded-2xl border border-leaf/25 bg-leaf-soft p-4">
                <Icon name="eye" size={22} className="mt-0.5 shrink-0 text-leaf" />
                <p className="text-base leading-relaxed">
                  <strong className="text-leaf">{t(lang, "shouldLookLike")} </strong>
                  {tx(lang, step.look)}
                </p>
              </div>
            )}

            {step.whistles !== undefined && (
              <div className="mt-6 rounded-2xl border border-line bg-paper p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t(lang, "whistleTarget")} {step.whistles}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <span className="font-mono-num text-5xl font-semibold text-ink" aria-live="polite">
                    {whistles[i] ?? 0}
                    <span className="text-2xl text-ink-soft">/{step.whistles}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setWhistles((w) => ({ ...w, [i]: (w[i] ?? 0) + 1 }))}
                    className="press-tactile flex h-13 flex-1 items-center justify-center rounded-full bg-ink px-6 font-bold text-cream hover:bg-chilli"
                  >
                    + {t(lang, "countWhistle")}
                  </button>
                  {(whistles[i] ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setWhistles((w) => ({ ...w, [i]: 0 }))}
                      className="text-sm font-semibold text-ink-soft hover:text-ink"
                    >
                      {t(lang, "reset")}
                    </button>
                  )}
                </div>
                {(whistles[i] ?? 0) >= step.whistles && (
                  <p className="mt-4 rounded-xl bg-chilli px-4 py-3 font-semibold text-paper">
                    {t(lang, "whistleDone")}
                  </p>
                )}
              </div>
            )}

            {step.timerSec !== undefined && (
              <div className="mt-6">
                {timerHere ? (
                  <div className={`rounded-2xl p-6 text-paper ${timer.done ? "bg-chilli" : "bg-ink"}`}>
                    <p className="font-mono-num text-center text-6xl font-semibold" aria-live="polite">
                      {timer.done ? t(lang, "timerDone") : mmss(timer.left)}
                    </p>
                    <div className="mt-4 flex justify-center gap-3">
                      {!timer.done && (
                        <button
                          type="button"
                          onClick={pauseResume}
                          className="press-tactile h-11 rounded-full bg-cream px-6 font-bold text-ink"
                        >
                          {t(lang, timer.endsAt ? "pause" : "resume")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setTimer(null)}
                        className="press-tactile h-11 rounded-full border border-cream/60 px-6 font-bold text-cream"
                      >
                        {t(lang, timer.done ? "close" : "reset")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => startTimer(step.timerSec!)}
                    className="press-tactile flex h-14 w-full items-center justify-center gap-2.5 rounded-full border-2 border-ink bg-paper text-lg font-bold hover:bg-ink hover:text-cream sm:w-auto sm:px-8"
                  >
                    <Icon name="timer" size={22} />
                    {t(lang, "startTimer")} · <span className="font-mono-num">{mmss(step.timerSec)}</span>
                  </button>
                )}
              </div>
            )}

            {step.fixes && step.fixes.length > 0 && (
              <details className="mt-6 rounded-2xl border border-line bg-paper p-4">
                <summary className="cursor-pointer font-semibold text-ink">
                  {t(lang, "ifThisHappens")}
                </summary>
                <ul className="mt-3 space-y-2 border-t border-line pt-3 text-base text-ink-soft">
                  {step.fixes.map((f, k) => (
                    <li key={k}>{tx(lang, f)}</li>
                  ))}
                </ul>
              </details>
            )}

            {awake && i === 0 && (
              <p className="mt-6 text-xs text-ink-soft">{t(lang, "screenAwake")}</p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Controls */}
      <footer className="sticky bottom-0 border-t border-line bg-cream/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-8">
        <div className="mx-auto mb-2.5 flex max-w-[1400px] items-center justify-center gap-1.5 lg:hidden" aria-hidden="true">
          {recipe.steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => goTo(idx)}
              aria-label={t(lang, "stepOf").replace("{i}", String(idx + 1)).replace("{n}", String(recipe.steps.length))}
              className={`h-1.5 rounded-full transition-all ${
                idx === i
                  ? "w-6 bg-chilli"
                  : idx < i
                    ? "w-2 bg-leaf/70"
                    : "w-2 bg-line-strong"
              }`}
            />
          ))}
        </div>
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => goTo(i - 1)}
            disabled={i === 0}
            className="press-tactile flex h-14 flex-1 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-paper text-base font-bold disabled:opacity-40 sm:max-w-[12rem]"
          >
            <Icon name="chevron-left" />
            {t(lang, "back")}
          </button>
          <span className="font-mono-num hidden text-sm text-ink-soft lg:block">
            {t(lang, "stepOf").replace("{i}", String(i + 1)).replace("{n}", String(recipe.steps.length))}
          </span>
          <button
            type="button"
            onClick={() => (last ? setFinished(true) : goTo(i + 1))}
            className="press-tactile flex h-14 flex-[2] items-center justify-center gap-1.5 rounded-full bg-chilli text-base font-bold text-paper hover:bg-[#9c3120] sm:max-w-[18rem]"
          >
            {t(lang, last ? "finish" : "next")}
            {!last && <Icon name="chevron-right" />}
          </button>
        </div>
      </footer>
    </div>
  );
}
