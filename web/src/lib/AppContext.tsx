import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchBootstrap } from "./api";
import { DEFAULT_DAILY_REF, DEFAULT_ML_PER } from "./recipe-math";
import { DEFAULT_AI_SETTINGS, DEFAULT_USER, KEYS, useLocalStore } from "./local-store";
import type {
  EnrichedRecipe,
  GlossaryTerm,
  Ingredient,
  Nutrients,
  PersonaId,
  UserAISettings,
  UserPersona,
} from "./types";
import { PERSONAS } from "./types";

type AppCtx = {
  loading: boolean;
  error: string | null;
  recipes: EnrichedRecipe[];
  ingredients: Ingredient[];
  ingMap: Record<string, Ingredient>;
  glossary: GlossaryTerm[];
  termById: Record<string, GlossaryTerm>;
  mlPer: Record<string, number>;
  dailyRef: Nutrients;
  highProteinG: number;
  llmConfigured: boolean;
  llmProvider?: string;
  localCliEnabled: boolean;
  availableClis: string[];
  aiSettings: UserAISettings;
  setAiSettings: (next: UserAISettings | ((prev: UserAISettings) => UserAISettings)) => void;
  refresh: () => Promise<void>;
  personaId: PersonaId;
  user: UserPersona;
  setPersonaId: (id: PersonaId) => void;
  authOpen: boolean;
  requireAuth: (onSuccess?: () => void) => boolean;
  closeAuth: () => void;
  completeAuth: (id: PersonaId) => void;
};

const AppContext = createContext<AppCtx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recipes, setRecipes] = useState<EnrichedRecipe[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [glossary, setGlossary] = useState<GlossaryTerm[]>([]);
  const [mlPer, setMlPer] = useState<Record<string, number>>(DEFAULT_ML_PER);
  const [dailyRef, setDailyRef] = useState<Nutrients>(DEFAULT_DAILY_REF);
  const [highProteinG, setHighProteinG] = useState(15);
  const [llmConfigured, setLlmConfigured] = useState(false);
  const [llmProvider, setLlmProvider] = useState<string | undefined>();
  const [localCliEnabled, setLocalCliEnabled] = useState(false);
  const [availableClis, setAvailableClis] = useState<string[]>([]);

  const [personaId, setPersonaId] = useLocalStore<PersonaId>(KEYS.user, DEFAULT_USER);
  const [aiSettings, setAiSettings] = useLocalStore<UserAISettings>(KEYS.aiSettings, DEFAULT_AI_SETTINGS);
  const [authOpen, setAuthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchBootstrap();
      setRecipes(data.recipes);
      setIngredients(data.ingredients);
      setGlossary(data.glossary);
      setMlPer(data.mlPer ?? DEFAULT_ML_PER);
      setDailyRef(data.dailyRef ?? DEFAULT_DAILY_REF);
      setHighProteinG(data.highProteinG ?? 15);
      setLlmConfigured(Boolean(data.llmConfigured));
      setLlmProvider(data.llmProvider);
      setLocalCliEnabled(Boolean(data.localCliEnabled));
      setAvailableClis(data.availableClis ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load recipes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const ingMap = useMemo(
    () => Object.fromEntries(ingredients.map((i) => [i.id, i])),
    [ingredients],
  );
  const termById = useMemo(
    () => Object.fromEntries(glossary.map((t) => [t.id, t])),
    [glossary],
  );

  const requireAuth = useCallback(
    (onSuccess?: () => void) => {
      if (personaId !== "guest") return true;
      setPendingAction(() => onSuccess ?? null);
      setAuthOpen(true);
      return false;
    },
    [personaId],
  );

  const closeAuth = useCallback(() => {
    setAuthOpen(false);
    setPendingAction(null);
  }, []);

  const completeAuth = useCallback(
    (id: PersonaId) => {
      setPersonaId(id);
      setAuthOpen(false);
      if (pendingAction) {
        const fn = pendingAction;
        setPendingAction(null);
        setTimeout(fn, 0);
      }
    },
    [pendingAction, setPersonaId],
  );

  const value: AppCtx = {
    loading,
    error,
    recipes,
    ingredients,
    ingMap,
    glossary,
    termById,
    mlPer,
    dailyRef,
    highProteinG,
    llmConfigured,
    llmProvider,
    localCliEnabled,
    availableClis,
    aiSettings,
    setAiSettings,
    refresh,
    personaId,
    user: PERSONAS[personaId] ?? PERSONAS.guest,
    setPersonaId,
    authOpen,
    requireAuth,
    closeAuth,
    completeAuth,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
