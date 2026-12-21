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
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    // Audio blocked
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

  const [timer, setTimer] = useState<{ stepIdx: number; left: number; endsAt: number | null; done: boolean } | null>(null);
  const [ratings, setRatings] = useLocalStore(KEYS.ratings, EMPTY_RATINGS);
  const [note, setNote] = useState("");
  const [ratedOk, setRatedOk] = useState(false);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    let active = true;
    async function lock() {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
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

  if (!recipe) {
    return (
      <div className="p-6">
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
      await rateRecipe(recipe.slug, { userId: user.id, userName: user.name, stars, note });
      setRatedOk(true);
      await refresh();
    } catch {
      setRatedOk(true);
    }
  }

  if (finished) {
    const myRating = ratings[recipe.slug] ?? 0;
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center bg-cream px-6 text-center">
        <p className="font-display text-4xl text-chilli">{tx(lang, recipe.title)}</p>
        <p className="mt-4 text-2xl font-bold">{t(lang, "howDidItTurnOut")}</p>
        <div className="mt-4 flex gap-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => void handleRate(star)}
              aria-label={`${star} stars`}
              className={`text-5xl ${star <= myRating ? "text-turmeric" : "text-line"}`}
            >
              ★
            </button>
          ))}
        </div>
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t(lang, "ratingNotePlaceholder")}
          className="mt-4 w-full rounded-xl border border-line bg-paper p-3 text-sm"
        />
        {ratedOk && <p className="mt-2 font-semibold text-leaf">{t(lang, "thanksRating")}</p>}
        <Link
          to={href(lang, `/recipe/${recipe.slug}`)}
          className="mt-6 flex h-14 w-full items-center justify-center rounded-full bg-ink text-lg font-bold text-cream"
        >
          {t(lang, "backToRecipe")}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-cream">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <p className="font-semibold">
          {t(lang, "stepOf").replace("{i}", String(i + 1)).replace("{n}", String(recipe.steps.length))}
        </p>
        <Link
          to={href(lang, `/recipe/${recipe.slug}`)}
          aria-label={t(lang, "exitCook")}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper"
        >
          <Icon name="x" />
        </Link>
      </header>

      {/* Progress bar */}
      <div className="h-1.5 bg-line">
        <div
          className="h-full bg-chilli transition-all"
          style={{ width: `${((i + 1) / recipe.steps.length) * 100}%` }}
        />
      </div>

      {/* Running timer strip when on a different step */}
      {timer && !timerHere && (
        <button
          type="button"
          onClick={() => goTo(timer.stepIdx)}
          className={`flex items-center justify-between px-4 py-2 text-sm font-bold text-cream ${
            timer.done ? "bg-chilli" : "bg-ink"
          }`}
        >
          <span>
            {t(lang, "stepOf").replace("{i}", String(timer.stepIdx + 1)).replace("{n}", String(recipe.steps.length))}
          </span>
          <span className="tabular-nums">{timer.done ? t(lang, "timerDone") : mmss(timer.left)}</span>
        </button>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-5">
        <p className="text-[1.4rem] font-semibold leading-snug">{tx(lang, step.text)}</p>

        {step.safety && (
          <div className="mt-4 flex gap-3 rounded-xl bg-chilli-soft p-3 text-chilli">
            <Icon name="alert" size={22} className="mt-0.5 shrink-0" />
            <p className="text-[1rem]">
              <span className="font-bold">{t(lang, "safetyNote")}: </span>
              {tx(lang, step.safety)}
            </p>
          </div>
        )}

        {stepItems.length > 0 && (
          <div className="mt-5 rounded-xl border border-line bg-paper p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">{t(lang, "stepIngredients")}</p>
            <ul className="mt-1.5 space-y-1 text-[1.05rem]">
              {stepItems.map((it, idx) => {
                const ing = ingMap[it.ing];
                return (
                  <li key={idx}>
                    <span className="font-bold tabular-nums">{displayAmount(it, ing, factor, lang).text}</span>{" "}
                    {ing ? tx(lang, ing.name).split(" (")[0] : it.rawName || it.ing}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {step.terms && step.terms.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold text-ink-soft">{t(lang, "termsInStep")}</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {step.terms.map((tid) => {
                const term = termById[tid];
                if (!term) return null;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => setOpenTerm(openTerm === tid ? null : tid)}
                    className="rounded-full border border-turmeric bg-turmeric-soft px-3 py-1 text-sm font-semibold underline decoration-dotted"
                  >
                    {tx(lang, term.word)}
                  </button>
                );
              })}
            </div>
            {openTerm && termById[openTerm] && (
              <p className="mt-2 rounded-xl bg-paper p-3 text-sm border border-line">
                <span className="font-bold">{tx(lang, termById[openTerm].word)}: </span>
                {tx(lang, termById[openTerm].meaning)}
              </p>
            )}
          </div>
        )}

        {step.look && (
          <div className="mt-5 flex gap-3 rounded-xl bg-leaf-soft p-3">
            <Icon name="eye" size={22} className="mt-0.5 shrink-0 text-leaf" />
            <p className="text-[1.05rem]">
              <span className="font-bold">{t(lang, "shouldLookLike")} </span>
              {tx(lang, step.look)}
            </p>
          </div>
        )}

        {step.whistles !== undefined && (
          <div className="mt-5 rounded-xl border border-line bg-paper p-4">
            <p className="font-semibold">
              {t(lang, "whistleTarget")} {step.whistles}
            </p>
            <div className="mt-3 flex items-center gap-4">
              <span className="text-4xl font-bold tabular-nums" aria-live="polite">
                {whistles[i] ?? 0}
                <span className="text-xl text-ink-soft">/{step.whistles}</span>
              </span>
              <button
                type="button"
                onClick={() => setWhistles((w) => ({ ...w, [i]: (w[i] ?? 0) + 1 }))}
                className="flex h-12 flex-1 items-center justify-center rounded-full bg-ink font-bold text-cream"
              >
                + {t(lang, "countWhistle")}
              </button>
              {(whistles[i] ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setWhistles((w) => ({ ...w, [i]: 0 }))}
                  className="text-sm font-semibold text-ink-soft"
                >
                  {t(lang, "reset")}
                </button>
              )}
            </div>
            {(whistles[i] ?? 0) >= step.whistles && (
              <p className="mt-3 rounded-lg bg-chilli px-3 py-2 font-bold text-cream">{t(lang, "whistleDone")}</p>
            )}
          </div>
        )}

        {step.timerSec !== undefined && (
          <div className="mt-5">
            {timerHere ? (
              <div className={`rounded-xl p-4 text-cream ${timer.done ? "bg-chilli" : "bg-ink"}`}>
                <p className="text-center text-5xl font-bold tabular-nums" aria-live="polite">
                  {timer.done ? t(lang, "timerDone") : mmss(timer.left)}
                </p>
                <div className="mt-3 flex justify-center gap-3">
                  {!timer.done && (
                    <button
                      type="button"
                      onClick={pauseResume}
                      className="h-11 rounded-full bg-cream px-5 font-bold text-ink"
                    >
                      {t(lang, timer.endsAt ? "pause" : "resume")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTimer(null)}
                    className="h-11 rounded-full border border-cream px-5 font-bold"
                  >
                    {t(lang, timer.done ? "close" : "reset")}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => startTimer(step.timerSec!)}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-full border-2 border-ink text-lg font-bold"
              >
                <Icon name="timer" size={22} />
                {t(lang, "startTimer")} · {mmss(step.timerSec)}
              </button>
            )}
          </div>
        )}

        {step.fixes && step.fixes.length > 0 && (
          <details className="mt-5 rounded-xl border border-line bg-paper p-3">
            <summary className="cursor-pointer font-bold">{t(lang, "ifThisHappens")}</summary>
            <ul className="mt-2 space-y-2">
              {step.fixes.map((f, k) => (
                <li key={k} className="text-[1.05rem]">
                  {tx(lang, f)}
                </li>
              ))}
            </ul>
          </details>
        )}

        {awake && i === 0 && <p className="mt-6 text-center text-sm text-ink-soft">{t(lang, "screenAwake")}</p>}
      </div>

      <footer className="grid grid-cols-[1fr_2fr] gap-3 border-t border-line bg-cream px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <button
          type="button"
          onClick={() => goTo(i - 1)}
          disabled={i === 0}
          className="flex h-14 items-center justify-center gap-1 rounded-full border border-line bg-paper text-lg font-bold disabled:opacity-40"
        >
          <Icon name="chevron-left" />
          {t(lang, "back")}
        </button>
        <button
          type="button"
          onClick={() => (last ? setFinished(true) : goTo(i + 1))}
          className="flex h-14 items-center justify-center gap-1 rounded-full bg-chilli text-lg font-bold text-cream"
        >
          {t(lang, last ? "finish" : "next")}
          {!last && <Icon name="chevron-right" />}
        </button>
      </footer>
    </div>
  );
}
