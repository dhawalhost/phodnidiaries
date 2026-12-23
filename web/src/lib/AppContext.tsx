import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchBootstrap, fetchMe, logoutUser } from "./api";
import { DEFAULT_DAILY_REF, DEFAULT_ML_PER } from "./recipe-math";
import { DEFAULT_AI_SETTINGS, KEYS, useLocalStore } from "./local-store";
import type {
  AuthUser,
  EnrichedRecipe,
  GlossaryTerm,
  Ingredient,
  Nutrients,
  PublicAdsConfig,
  T,
  UserAISettings,
} from "./types";

const EMPTY_ADS: PublicAdsConfig = {
  enabled: false,
  slots: [],
  sponsors: [],
};

const EMPTY_ANNOUNCEMENT: T = { en: "", hi: "" };

type AppCtx = {
  loading: boolean;
  authLoading: boolean;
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
  ads: PublicAdsConfig;
  announcement: T;
  grievanceEmail: string;
  registrationOpen: boolean;
  allowByok: boolean;
  maintenanceMode: boolean;
  dailyImportLimit: number;
  aiSettings: UserAISettings;
  setAiSettings: (next: UserAISettings | ((prev: UserAISettings) => UserAISettings)) => void;
  refresh: () => Promise<void>;
  user: AuthUser | null;
  isLoggedIn: boolean;
  isModerator: boolean;
  isSuperAdmin: boolean;
  setUser: (u: AuthUser | null) => void;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  authOpen: boolean;
  openAuth: () => void;
  requireAuth: (onSuccess?: () => void) => boolean;
  closeAuth: () => void;
  completeAuth: (u: AuthUser) => void;
};

const AppContext = createContext<AppCtx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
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
  const [ads, setAds] = useState<PublicAdsConfig>(EMPTY_ADS);
  const [announcement, setAnnouncement] = useState<T>(EMPTY_ANNOUNCEMENT);
  const [grievanceEmail, setGrievanceEmail] = useState("");
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [allowByok, setAllowByok] = useState(true);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [dailyImportLimit, setDailyImportLimit] = useState(20);

  const [user, setUser] = useState<AuthUser | null>(null);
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
      setAds(data.ads ?? EMPTY_ADS);
      setAnnouncement(data.announcement ?? EMPTY_ANNOUNCEMENT);
      setGrievanceEmail(data.grievanceEmail ?? "");
      setRegistrationOpen(data.registrationOpen !== false);
      setAllowByok(data.allowByok !== false);
      setMaintenanceMode(Boolean(data.maintenanceMode));
      setDailyImportLimit(data.dailyImportLimit ?? 20);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load recipes");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const me = await fetchMe();
      setUser(me);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void refreshAuth();
  }, [refresh, refreshAuth]);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      setUser(null);
    }
  }, []);

  const ingMap = useMemo(
    () => Object.fromEntries(ingredients.map((i) => [i.id, i])),
    [ingredients],
  );
  const termById = useMemo(
    () => Object.fromEntries(glossary.map((t) => [t.id, t])),
    [glossary],
  );

  const openAuth = useCallback(() => {
    setAuthOpen(true);
  }, []);

  const requireAuth = useCallback(
    (onSuccess?: () => void) => {
      if (user) return true;
      setPendingAction(() => onSuccess ?? null);
      setAuthOpen(true);
      return false;
    },
    [user],
  );

  const closeAuth = useCallback(() => {
    setAuthOpen(false);
    setPendingAction(null);
  }, []);

  const completeAuth = useCallback(
    (u: AuthUser) => {
      setUser(u);
      setAuthOpen(false);
      if (pendingAction) {
        const fn = pendingAction;
        setPendingAction(null);
        setTimeout(fn, 0);
      }
    },
    [pendingAction],
  );

  const value: AppCtx = {
    loading,
    authLoading,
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
    ads,
    announcement,
    grievanceEmail,
    registrationOpen,
    allowByok,
    maintenanceMode,
    dailyImportLimit,
    aiSettings,
    setAiSettings,
    refresh,
    user,
    isLoggedIn: Boolean(user),
    isModerator: user?.contributorLevel === "moderator" || user?.contributorLevel === "super_admin",
    isSuperAdmin: user?.contributorLevel === "super_admin",
    setUser,
    refreshAuth,
    logout,
    authOpen,
    openAuth,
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
