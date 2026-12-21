"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TERM_BY_ID } from "@/data/glossary";
import { getIngredient } from "@/data/ingredients";
import { href, t, tx } from "@/lib/i18n";
import { EMPTY_RATINGS, KEYS, useLocalStore } from "@/lib/local-store";
import { displayAmount } from "@/lib/recipe-math";
import type { Lang, Recipe } from "@/lib/types";
import { Icon } from "./Icon";

type Timer = { step: number; total: number; endsAt: number | null; left: number; done: boolean };

function mmss(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((at) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.2;
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 0.2);
    });
  } catch {
    // No audio available: the screen message still shows.
  }
  navigator.vibrate?.([300, 150, 300]);
}

export function CookMode({ recipe, lang }: { recipe: Recipe; lang: Lang }) {
  const params = useSearchParams();
  const servings = Math.min(20, Math.max(1, Number(params.get("servings")) || recipe.baseServings));
  const factor = servings / recipe.baseServings;

  const [i, setI] = useState(0);
  const [finished, setFinished] = useState(false);
  const [timer, setTimer] = useState<Timer | null>(null);
  const [whistles, setWhistles] = useState<Record<number, number>>({});
  const [openTerm, setOpenTerm] = useState<string | null>(null);
  const [ratings, setRatings] = useLocalStore(KEYS.ratings, EMPTY_RATINGS);
  const [awake, setAwake] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const step = recipe.steps[i];
  const last = i === recipe.steps.length - 1;

  // Keep the screen on while cooking.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    async function request() {
      try {
        lock = (await navigator.wakeLock?.request("screen")) ?? null;
        if (!cancelled) setAwake(Boolean(lock));
      } catch {
        setAwake(false);
      }
    }
    request();
    const onVisible = () => document.visibilityState === "visible" && request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, []);

  // Timer tick.
  useEffect(() => {
    if (!timer?.endsAt) return;
    const id = window.setInterval(() => {
      setTimer((tm) => {
        if (!tm?.endsAt) return tm;
        const left = (tm.endsAt - Date.now()) / 1000;
        if (left <= 0) {
          beep();
          return { ...tm, left: 0, endsAt: null, done: true };
        }
        return { ...tm, left };
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [timer?.endsAt]);

  function goTo(n: number) {
    setI(Math.min(recipe.steps.length - 1, Math.max(0, n)));
    setOpenTerm(null);
    topRef.current?.scrollTo({ top: 0 });
  }

  function startTimer(sec: number) {
    setTimer({ step: i, total: sec, left: sec, endsAt: Date.now() + sec * 1000, done: false });
  }
  function pauseResume() {
    setTimer((tm) => {
      if (!tm || tm.done) return tm;
      return tm.endsAt ? { ...tm, endsAt: null } : { ...tm, endsAt: Date.now() + tm.left * 1000 };
    });
  }

  const timerHere = timer && timer.step === i;
  const rating = ratings[recipe.slug] ?? 0;

  if (finished) {
    return (
      <div className="fixed inset-0 z-40 mx-auto flex max-w-md flex-col items-center justify-center bg-cream px-6 text-center">
        <p className="font-display text-3xl">{t(lang, "howDidItTurnOut")}</p>
        <div className="mt-5 flex gap-2" role="radiogroup" aria-label={t(lang, "howDidItTurnOut")}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n}/5`}
              onClick={() => setRatings((r) => ({ ...r, [recipe.slug]: n }))}
              className={`text-5xl ${n <= rating ? "text-turmeric" : "text-line"}`}
            >
              ★
            </button>
          ))}
        </div>
        {rating > 0 && <p className="mt-3 text-ink-soft">{t(lang, "thanksRating")}</p>}
        <Link
          href={href(lang, `/recipe/${recipe.slug}`)}
          className="mt-8 flex h-12 items-center rounded-full bg-chilli px-6 font-bold text-cream"
        >
          {t(lang, "backToRecipe")}
        </Link>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 mx-auto flex max-w-md flex-col bg-cream">
      {/* Header and progress */}
      <header className="border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-center justify-between">
          <Link
            href={href(lang, `/recipe/${recipe.slug}`)}
            aria-label={t(lang, "exitCook")}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper"
          >
            <Icon name="x" />
          </Link>
          <p className="text-lg font-bold">
            {t(lang, "step")} {i + 1} {t(lang, "of")} {recipe.steps.length}
          </p>
          <span className="w-10" />
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-leaf transition-all" style={{ width: `${((i + 1) / recipe.steps.length) * 100}%` }} />
        </div>
        {timer && !timerHere && (
          <button
            type="button"
            onClick={() => goTo(timer.step)}
            className={`mt-3 flex w-full items-center justify-between rounded-full px-4 py-2 font-semibold ${
              timer.done ? "animate-pulse bg-chilli text-cream" : "bg-ink text-cream"
            }`}
          >
            <span className="flex items-center gap-2">
              <Icon name="timer" size={18} />
              {t(lang, "step")} {timer.step + 1}
            </span>
            <span className="tabular-nums">{timer.done ? t(lang, "timerDone") : mmss(timer.left)}</span>
          </button>
        )}
      </header>

      {/* Step */}
      <div ref={topRef} className="flex-1 overflow-y-auto px-5 py-5">
        <p className="text-[1.55rem] font-semibold leading-snug">{tx(lang, step.text)}</p>

        {step.terms && step.terms.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {step.terms.map((id) => {
              const term = TERM_BY_ID[id];
              if (!term) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOpenTerm(openTerm === id ? null : id)}
                  aria-expanded={openTerm === id}
                  className="rounded-full border border-dashed border-ink-soft px-3 py-1 text-[0.95rem]"
                >
                  {lang === "en" ? "What is" : "क्या है"} <span className="font-bold underline decoration-dotted">{tx(lang, term.word)}</span>?
                </button>
              );
            })}
          </div>
        )}
        {openTerm && TERM_BY_ID[openTerm] && (
          <p className="mt-2 rounded-xl bg-paper p-3 text-[1.05rem]" role="note">
            {tx(lang, TERM_BY_ID[openTerm].meaning)}
          </p>
        )}

        {step.uses && step.uses.length > 0 && (
          <div className="mt-5">
            <p className="text-sm font-bold uppercase tracking-wide text-ink-soft">{t(lang, "youNeed")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {step.uses.map((use) => {
                const [id, g] = use.split("#");
                const groups = g === undefined ? recipe.groups : [recipe.groups[Number(g)]];
                const items = groups.flatMap((grp) => grp.items).filter((it) => it.ing === id);
                return items.map((item, k) => (
                  <li key={`${use}-${k}`} className="rounded-xl border border-line bg-paper px-3 py-1.5 text-[1.05rem]">
                    <span className="font-bold">{displayAmount(item, factor, lang).text}</span>{" "}
                    {tx(lang, getIngredient(id).name)}
                    {item.note && <span className="block text-sm text-ink-soft">{tx(lang, item.note)}</span>}
                  </li>
                ));
              })}
            </ul>
          </div>
        )}

        {step.safety && (
          <div className="mt-5 flex gap-3 rounded-xl border-2 border-chilli bg-chilli-soft p-3">
            <Icon name="alert" size={22} className="mt-0.5 shrink-0 text-chilli" />
            <p className="text-[1.05rem]">
              <span className="font-bold">{t(lang, "safety")}: </span>
              {tx(lang, step.safety)}
            </p>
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
                    <button type="button" onClick={pauseResume} className="h-11 rounded-full bg-cream px-5 font-bold text-ink">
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

      {/* Back / Next in thumb reach */}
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
