import { useEffect, useState } from "react";
import { t } from "../lib/i18n";
import type { Lang } from "../lib/types";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "phodni.pwaDismissed.v1";

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    Boolean(nav.standalone)
  );
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(ua);
  const isSafari = /safari/.test(ua) && !/crios|fxios|edgios|opios/.test(ua);
  return isIos && isSafari;
}

export function PwaBar({ lang }: { lang: Lang }) {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [standalone, setStandalone] = useState(() => isStandaloneMode());
  const [showIosHint, setShowIosHint] = useState(() => !isStandaloneMode() && isIosSafari());

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setStandalone(true);
      setShowIosHint(false);
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }

  async function handleInstall() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") {
      setInstallEvent(null);
      setStandalone(true);
    }
  }

  const showInstallBanner = !standalone && !dismissed && (Boolean(installEvent) || showIosHint);

  if (online && !showInstallBanner) return null;

  return (
    <div className="no-print mx-auto w-full max-w-[1400px] space-y-2 px-4 pt-3 sm:px-6 lg:px-10">
      {!online && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-turmeric/40 bg-turmeric-soft px-3.5 py-2 text-xs font-semibold text-ink"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-turmeric" aria-hidden="true" />
          <span>{t(lang, "offlineNotice")}</span>
        </div>
      )}

      {showInstallBanner && (
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-paper px-3.5 py-3 shadow-sm lg:hidden">
          <div className="shrink-0">
            <Logo size={36} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-tight text-ink">
              {t(lang, "pwaInstallTitle")}
            </p>
            <p className="mt-0.5 text-xs leading-snug text-ink-soft">
              {installEvent ? t(lang, "pwaInstallSub") : t(lang, "pwaIosHint")}
            </p>
          </div>
          {installEvent && (
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="press-tactile h-9 shrink-0 rounded-full bg-chilli px-4 text-xs font-semibold text-paper hover:bg-chilli-dark"
            >
              {t(lang, "pwaInstallBtn")}
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            aria-label={t(lang, "close")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-cream-deep hover:text-ink"
          >
            <Icon name="x" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
