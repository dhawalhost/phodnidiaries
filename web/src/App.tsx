import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useParams } from "react-router-dom";
import { BottomNav } from "./components/BottomNav";
import { Logo } from "./components/Logo";
import { PwaBar } from "./components/PwaBar";
import { AuthModal } from "./components/RecipeBits";
import { TopBar } from "./components/TopBar";
import { AppProvider } from "./lib/AppContext";
import { useApp } from "./lib/AppContext";
import { href, isLang, t, tx } from "./lib/i18n";
import type { Lang } from "./lib/types";
import { CookPage } from "./pages/CookPage";
import { HomePage } from "./pages/HomePage";
import { RecipePage } from "./pages/RecipePage";
import { SavedPage } from "./pages/SavedPage";
import { SearchPage } from "./pages/SearchPage";

// Screens most visitors never open load only when needed, keeping the first download small.
const AddPage = lazy(() => import("./pages/AddPage").then((m) => ({ default: m.AddPage })));
const AdminPage = lazy(() => import("./pages/AdminPage").then((m) => ({ default: m.AdminPage })));
const LegalPage = lazy(() => import("./pages/LegalPage").then((m) => ({ default: m.LegalPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));

function PageLoading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-chilli" />
    </div>
  );
}

function EditorialFooter({ lang }: { lang: Lang }) {
  return (
    <footer className="mt-20 hidden border-t border-line bg-cream-deep/45 lg:block">
      <div className="mx-auto flex max-w-[1400px] items-start justify-between gap-12 px-10 py-12 text-sm text-ink-soft">
        <div className="max-w-sm">
          <div className="flex items-center gap-2.5 text-ink">
            <Logo size={28} />
            <span className="font-display text-xl">{t(lang, "appName")}</span>
          </div>
          <p className="mt-3 leading-relaxed">
            {t(lang, "tagline")}. {t(lang, "nutritionNote")}
          </p>
        </div>
        <div className="flex gap-12">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink">{t(lang, "appName")}</p>
            <ul className="space-y-1.5">
              <li><Link to={href(lang)} className="hover:text-chilli">{t(lang, "navHome")}</Link></li>
              <li><Link to={href(lang, "/search")} className="hover:text-chilli">{t(lang, "navSearch")}</Link></li>
              <li><Link to={href(lang, "/add")} className="hover:text-chilli">{t(lang, "addTitle")}</Link></li>
            </ul>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink">{t(lang, "policyGroupTitle")}</p>
            <ul className="space-y-1.5">
              <li><Link to={href(lang, "/privacy")} className="hover:text-chilli">{t(lang, "legalPrivacyLink")}</Link></li>
              <li><Link to={href(lang, "/terms")} className="hover:text-chilli">{t(lang, "legalTermsLink")}</Link></li>
              <li><Link to={href(lang, "/guidelines")} className="hover:text-chilli">{t(lang, "legalGuidelinesLink")}</Link></li>
            </ul>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink">{t(lang, "language")}</p>
            <ul className="space-y-1.5">
              <li><Link to="/en" className="hover:text-chilli">English</Link></li>
              <li><Link to="/hi" className="hover:text-chilli">हिंदी</Link></li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}

function AnnouncementBanner({ lang }: { lang: Lang }) {
  const { announcement } = useApp();
  const msg = tx(lang, announcement).trim();
  if (!msg) return null;
  return (
    <div className="border-b border-turmeric/40 bg-turmeric-soft px-4 py-2 text-center text-xs font-semibold text-ink">
      {msg}
    </div>
  );
}

function Shell({ children, fullScreen = false }: { children: (lang: Lang) => React.ReactNode; fullScreen?: boolean }) {
  const { lang: rawLang } = useParams();
  const lang: Lang = isLang(rawLang) ? rawLang : "en";

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  if (fullScreen) {
    return (
      <>
        <Suspense fallback={<PageLoading />}>{children(lang)}</Suspense>
        <AuthModal lang={lang} />
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      <TopBar lang={lang} />
      <AnnouncementBanner lang={lang} />
      <PwaBar lang={lang} />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pb-8">
        <Suspense fallback={<PageLoading />}>{children(lang)}</Suspense>
      </main>
      <EditorialFooter lang={lang} />
      <BottomNav lang={lang} />
      <AuthModal lang={lang} />
    </div>
  );
}

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/en" replace />} />
          <Route path="/:lang" element={<Shell>{(lang) => <HomePage lang={lang} />}</Shell>} />
          <Route path="/:lang/search" element={<Shell>{(lang) => <SearchPage lang={lang} />}</Shell>} />
          <Route path="/:lang/add" element={<Shell>{(lang) => <AddPage lang={lang} />}</Shell>} />
          <Route path="/:lang/saved" element={<Shell>{(lang) => <SavedPage lang={lang} />}</Shell>} />
          <Route path="/:lang/profile" element={<Shell>{(lang) => <ProfilePage lang={lang} />}</Shell>} />
          <Route path="/:lang/admin" element={<Shell>{(lang) => <AdminPage lang={lang} />}</Shell>} />
          <Route path="/:lang/privacy" element={<Shell>{(lang) => <LegalPage lang={lang} kind="privacy" />}</Shell>} />
          <Route path="/:lang/terms" element={<Shell>{(lang) => <LegalPage lang={lang} kind="terms" />}</Shell>} />
          <Route path="/:lang/guidelines" element={<Shell>{(lang) => <LegalPage lang={lang} kind="guidelines" />}</Shell>} />
          <Route path="/:lang/recipe/:slug" element={<Shell>{(lang) => <RecipePage lang={lang} />}</Shell>} />
          <Route
            path="/:lang/recipe/:slug/cook"
            element={<Shell fullScreen>{(lang) => <CookPage lang={lang} />}</Shell>}
          />
          <Route path="*" element={<Navigate to="/en" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
