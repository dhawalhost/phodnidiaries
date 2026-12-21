"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Tiny localStorage store for guest data (saved recipes, shopping list, ratings).
 * In the MVP this syncs to the user's account after login.
 */
const listeners = new Set<() => void>();
const cache = new Map<string, unknown>();

function read<T>(key: string, fallback: T): T {
  if (cache.has(key)) return cache.get(key) as T;
  let value = fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) value = JSON.parse(raw) as T;
  } catch {
    // Private mode or blocked storage: fall back to memory only.
  }
  cache.set(key, value);
  return value;
}

function write<T>(key: string, value: T) {
  cache.set(key, value);
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore: the in-memory value still works for this visit.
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

export type ShoppingItem = { ing: string; text: string; recipe: string };

export const KEYS = {
  saved: "pd.saved",
  shopping: "pd.shopping",
  ratings: "pd.ratings",
} as const;

export const EMPTY_LIST: string[] = [];
export const EMPTY_SHOPPING: ShoppingItem[] = [];
export const EMPTY_RATINGS: Record<string, number> = {};
