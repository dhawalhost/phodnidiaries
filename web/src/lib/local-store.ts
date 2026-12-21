import { useCallback, useSyncExternalStore } from "react";
import type { PersonaId, UserAISettings } from "./types";

const listeners = new Set<() => void>();
const cache = new Map<string, unknown>();

function read<T>(key: string, fallback: T): T {
  if (cache.has(key)) return cache.get(key) as T;
  let value = fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) value = JSON.parse(raw) as T;
  } catch {
    // ignore blocked storage
  }
  cache.set(key, value);
  return value;
}

function write<T>(key: string, value: T) {
  cache.set(key, value);
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useLocalStore<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key, fallback),
    () => fallback,
  );
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = read(key, fallback);
      write(key, typeof next === "function" ? (next as (p: T) => T)(prev) : next);
    },
    [key, fallback],
  );
  return [value, set];
}

export type ShoppingItem = { ing: string; text: string; group: string; recipe: string };

export const KEYS = {
  saved: "pd.saved",
  shopping: "pd.shopping",
  ratings: "pd.ratings",
  user: "pd.user",
  aiSettings: "pd.aiSettings",
} as const;

export const EMPTY_LIST: string[] = [];
export const EMPTY_SHOPPING: ShoppingItem[] = [];
export const EMPTY_RATINGS: Record<string, number> = {};
export const DEFAULT_USER: PersonaId = "guest";
export const DEFAULT_AI_SETTINGS: UserAISettings = {
  mode: "default",
  provider: "gemini",
  apiKey: "",
  model: "",
  baseUrl: "",
  cli: "claude",
  bridgeUrl: "http://127.0.0.1:43115",
  bridgeToken: "",
};
