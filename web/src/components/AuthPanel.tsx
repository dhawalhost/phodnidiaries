import { useState } from "react";
import { Link } from "react-router-dom";
import { loginUser, registerUser } from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t } from "../lib/i18n";
import type { AuthUser, Lang } from "../lib/types";

export function AuthPanel({
  lang,
  onSuccess,
  initialMode = "login",
}: {
  lang: Lang;
  onSuccess?: (user: AuthUser) => void;
  initialMode?: "login" | "register";
}) {
  const { completeAuth } = useApp();
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmAge18, setConfirmAge18] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [consentAnalytics, setConsentAnalytics] = useState(false);
  const [consentAds, setConsentAds] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user =
        mode === "login"
          ? await loginUser({ email, password })
          : await registerUser({
              displayName,
              email,
              password,
              preferredLang: lang,
              confirmAge18,
              acceptTerms,
              consentAnalytics,
              consentPersonalizedAds: consentAds,
            });
      completeAuth(user);
      onSuccess?.(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="flex gap-1 rounded-full border border-line bg-cream-deep/60 p-1 text-xs font-semibold">
        {(["login", "register"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={`flex-1 rounded-full py-2 transition-colors ${
              mode === m ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
            }`}
          >
            {t(lang, m === "login" ? "authSignIn" : "authCreateAccount")}
          </button>
        ))}
      </div>

      {mode === "register" && (
        <label className="block">
          <span className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
            {t(lang, "authDisplayName")}
          </span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-paper px-3.5 text-sm text-ink outline-none focus:border-chilli"
          />
        </label>
      )}

      <label className="block">
        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          {t(lang, "authEmail")}
        </span>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-paper px-3.5 text-sm text-ink outline-none focus:border-chilli"
        />
      </label>

      <label className="block">
        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
          {t(lang, "authPassword")}
        </span>
        <input
          type="password"
          required
          minLength={mode === "register" ? 8 : 1}
          maxLength={128}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "register" ? t(lang, "authPasswordHint") : ""}
          className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-paper px-3.5 text-sm text-ink outline-none focus:border-chilli"
        />
      </label>

      {mode === "register" && (
        <div className="space-y-2.5 rounded-xl border border-line bg-paper p-3.5 text-xs leading-relaxed text-ink">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              required
              checked={confirmAge18}
              onChange={(e) => setConfirmAge18(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-chilli"
            />
            <span>{t(lang, "authAgeConfirm")}</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              required
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-chilli"
            />
            <span>
              {t(lang, "authTermsAccept")}{" "}
              <Link to={href(lang, "/terms")} className="font-semibold text-chilli underline underline-offset-2">
                {t(lang, "legalTermsLink")}
              </Link>{" "}
              ·{" "}
              <Link to={href(lang, "/privacy")} className="font-semibold text-chilli underline underline-offset-2">
                {t(lang, "legalPrivacyLink")}
              </Link>
            </span>
          </label>
          <div className="space-y-2 border-t border-line pt-2.5 text-ink-soft">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={consentAnalytics}
                onChange={(e) => setConsentAnalytics(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-leaf"
              />
              <span>{t(lang, "authConsentAnalytics")}</span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={consentAds}
                onChange={(e) => setConsentAds(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-leaf"
              />
              <span>{t(lang, "authConsentAds")}</span>
            </label>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-chilli/40 bg-chilli-soft px-3.5 py-2.5 text-xs font-medium text-chilli">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="press-tactile h-12 w-full rounded-full bg-chilli text-sm font-semibold text-paper hover:bg-chilli-dark disabled:opacity-60"
      >
        {busy
          ? "..."
          : t(lang, mode === "login" ? "authSignIn" : "authCreateAccount")}
      </button>
    </form>
  );
}
