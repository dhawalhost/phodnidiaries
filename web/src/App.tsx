import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { BottomNav } from "./components/BottomNav";
import { AuthModal } from "./components/RecipeBits";
import { TopBar } from "./components/TopBar";
import { AppProvider } from "./lib/AppContext";
import { isLang } from "./lib/i18n";
import type { Lang } from "./lib/types";
import { AddPage } from "./pages/AddPage";
import { CookPage } from "./pages/CookPage";
import { HomePage } from "./pages/HomePage";
import { ProfilePage } from "./pages/ProfilePage";
import { RecipePage } from "./pages/RecipePage";
import { SavedPage } from "./pages/SavedPage";
import { SearchPage } from "./pages/SearchPage";

function Shell({ children, fullScreen = false }: { children: (lang: Lang) => React.ReactNode; fullScreen?: boolean }) {
  const { lang: rawLang } = useParams();
  const lang: Lang = isLang(rawLang) ? rawLang : "en";

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  if (fullScreen) {
    return (
      <>
        {children(lang)}
        <AuthModal lang={lang} />
      </>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-cream shadow-[0_0_0_1px_var(--color-line)]">
      <TopBar lang={lang} />
      <main className="flex-1 pb-24">{children(lang)}</main>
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
