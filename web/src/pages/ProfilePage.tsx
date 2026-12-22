import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import {
  checkBridgeHealth,
  connectConnector,
  disconnectConnector,
  expireEdit,
  fetchConnectors,
  fetchEdits,
  fetchModerationQueue,
  fetchSubmissions,
  moderateSubmission,
  resolveEdit,
  resolveReport,
  submitConnectorCode,
  testConnector,
} from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t, tx } from "../lib/i18n";
import {
  PERSONAS,
  type ConnectorInfo,
  type ConnectorLoginSession,
  type EditSuggestion,
  type Lang,
  type LLMProviderId,
  type PersonaId,
  type ReportItem,
  type Submission,
} from "../lib/types";

export function ProfilePage({ lang }: { lang: Lang }) {
  const { personaId, setPersonaId, user, refresh, aiSettings, setAiSettings } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") ?? "submissions") as "submissions" | "edits" | "moderation";

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [edits, setEdits] = useState<EditSuggestion[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [connectorsEnabled, setConnectorsEnabled] = useState(false);
  const [connectorBusy, setConnectorBusy] = useState<string | null>(null);
  const [loginSession, setLoginSession] = useState<ConnectorLoginSession | null>(null);
  const [authCode, setAuthCode] = useState("");
  const [submittingCode, setSubmittingCode] = useState(false);
  const [connectorNotice, setConnectorNotice] = useState<Record<string, { kind: "error" | "ok"; text: string }>>({});
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [bridgeClis, setBridgeClis] = useState<string[]>([]);
  const [bridgeStatus, setBridgeStatus] = useState<"idle" | "checking" | "ok" | "error">("idle");
  const [bridgeErr, setBridgeErr] = useState<string | null>(null);

  const loadConnectors = useCallback(async () => {
    try {
      const res = await fetchConnectors();
      setConnectorsEnabled(res.enabled);
      setConnectors(res.connectors);
      return res.connectors;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    if (aiSettings.mode === "cli") {
      void loadConnectors();
    }
  }, [aiSettings.mode, loadConnectors]);

  // Fast 1-CLI poll while a browser sign-in session is active (~200ms vs ~4s for all 6).
  useEffect(() => {
    if (!loginSession?.started || submittingCode) return;
    const cid = loginSession.connectorId;
    const timer = setInterval(() => {
      void testConnector(cid)
        .then((res) => {
          setConnectors((prev) => prev.map((x) => (x.id === cid ? res.connector : x)));
          if (res.connector.authenticated) {
            setLoginSession(null);
            setAuthCode("");
            setAiSettings((prev) => ({ ...prev, cli: cid, mode: "cli" }));
            setConnectorNotice((prev) => ({
              ...prev,
              [cid]: { kind: "ok", text: `${res.connector.name} connected and set as active import engine.` },
            }));
          } else if (res.pendingLogin === false) {
            setLoginSession(null);
          }
        })
        .catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [loginSession, submittingCode, setAiSettings]);

  async function handleConnect(c: ConnectorInfo) {
    setConnectorBusy(c.id);
    setLoginSession(null);
    setAuthCode("");
    setConnectorNotice((prev) => {
      const next = { ...prev };
      delete next[c.id];
      return next;
    });
    try {
      const session = await connectConnector(c.id);
      setLoginSession(session);
      if (!session.started) {
        setConnectorNotice((prev) => ({ ...prev, [c.id]: { kind: "ok", text: session.message } }));
      }
    } catch (e) {
      setConnectorNotice((prev) => ({
        ...prev,
        [c.id]: { kind: "error", text: e instanceof Error ? e.message : "Could not start sign-in" },
      }));
    } finally {
      setConnectorBusy(null);
    }
  }

  async function handleSubmitCode(c: ConnectorInfo, e: React.FormEvent) {
    e.preventDefault();
    const code = authCode.trim();
    if (!code) return;
    setSubmittingCode(true);
    setConnectorNotice((prev) => {
      const next = { ...prev };
      delete next[c.id];
      return next;
    });
    try {
      const res = await submitConnectorCode(c.id, code);
      setConnectors((prev) => prev.map((x) => (x.id === c.id ? res.connector : x)));
      if (res.ok) {
        setLoginSession(null);
        setAuthCode("");
        setAiSettings((prev) => ({ ...prev, mode: "cli", cli: c.id }));
        setConnectorNotice((prev) => ({
          ...prev,
          [c.id]: { kind: "ok", text: `${c.name} connected and set as active import engine.` },
        }));
      } else {
        const msg = res.message || "Code was not accepted — click Connect to get a fresh sign-in link.";
        setConnectorNotice((prev) => ({ ...prev, [c.id]: { kind: "error", text: msg } }));
        if (!res.sessionActive) {
          setLoginSession(null);
          setAuthCode("");
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not verify code";
      setConnectorNotice((prev) => ({ ...prev, [c.id]: { kind: "error", text: msg } }));
      setLoginSession(null);
      setAuthCode("");
    } finally {
      setSubmittingCode(false);
    }
  }

  async function handleDisconnect(c: ConnectorInfo) {
    setConnectorBusy(c.id);
    try {
      await disconnectConnector(c.id);
      if (loginSession?.connectorId === c.id) setLoginSession(null);
      await loadConnectors();
      setToast(`${c.name} disconnected.`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Could not disconnect");
    } finally {
      setConnectorBusy(null);
    }
  }

  async function handleTestConnector(c: ConnectorInfo) {
    setConnectorBusy(c.id);
    try {
      const res = await testConnector(c.id);
      setConnectors((prev) => prev.map((x) => (x.id === c.id ? res.connector : x)));
      setToast(`${res.connector.name}: ${res.connector.authDetail}`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Test failed");
    } finally {
      setConnectorBusy(null);
    }
  }

  function copyCmd(cmd: string) {
    void navigator.clipboard?.writeText(cmd).then(() => {
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 2000);
    });
  }

  async function handleTestBridge() {
    setBridgeStatus("checking");
    setBridgeErr(null);
    try {
      const url = aiSettings.bridgeUrl?.trim() || "http://127.0.0.1:43115";
      const res = await checkBridgeHealth(url);
      setBridgeClis(res.clis);
      setBridgeStatus("ok");
      if (res.clis.length > 0 && !res.clis.includes(aiSettings.cli)) {
        setAiSettings({ ...aiSettings, cli: res.clis[0] });
      }
    } catch (e) {
      setBridgeStatus("error");
      setBridgeErr(e instanceof Error ? e.message : t(lang, "bridgeError"));
    }
  }

  const loadData = useCallback(async () => {
    try {
      const [subs, ed, mod] = await Promise.all([
        fetchSubmissions(),
        fetchEdits(),
        fetchModerationQueue(),
      ]);
      setSubmissions(Array.isArray(subs) ? subs : []);
      setEdits(Array.isArray(ed) ? ed : []);
      setReports(Array.isArray(mod?.reports) ? mod.reports : []);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleModSub(id: string, action: "publish" | "needs_changes" | "reject") {
    try {
      await moderateSubmission(id, { action, note: noteById[id] ?? "", modName: user.name });
      setToast(`Submission marked: ${action}`);
      await loadData();
      await refresh();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  async function handleResolveEdit(id: string, action: "approve" | "reject") {
    try {
      await resolveEdit(id, { action, resolverName: user.name, note: noteById[id] ?? "" });
      setToast(`Edit ${action}d`);
      await loadData();
      await refresh();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  async function handleExpire(id: string) {
    try {
      await expireEdit(id);
      setToast("14 days simulated — edit escalated to moderator queue.");
      await loadData();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  async function handleReportAction(id: string, action: "dismiss" | "hide") {
    try {
      await resolveReport(id, action);
      setToast(`Report ${action}ed`);
      await loadData();
      await refresh();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Error");
    }
  }

  const pendingSubs = submissions.filter((s) => s.status === "in_review");
  const pendingEdits = edits.filter((e) => e.status === "pending" || e.status === "escalated");

  return (
    <div className="pt-6 pb-12">
      <header className="reveal border-b border-line pb-6">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
          Account & Workspace
        </p>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="font-display text-4xl leading-[1.06] tracking-tight text-ink sm:text-5xl">
            {t(lang, "profileTitle")}
          </h1>
          <span className="text-sm text-ink-soft">
            Signed in as <strong className="text-ink">{user.name}</strong>
          </span>
        </div>
      </header>

      <div className="mt-8 lg:grid lg:grid-cols-12 lg:gap-12">
        <aside className="reveal reveal-delay-1 min-w-0 space-y-5 lg:col-span-5">
          <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
            <h2 className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
              {t(lang, "language")}
            </h2>
            <div className="mt-3 flex gap-2">
              <Link
                to="/en/profile"
                className={`press-tactile flex-1 rounded-full border py-2 text-center text-sm font-semibold transition-colors ${
                  lang === "en" ? "border-ink bg-ink text-paper" : "border-line bg-cream/60 text-ink hover:border-ink"
                }`}
              >
                English
              </Link>
              <Link
                to="/hi/profile"
                className={`press-tactile flex-1 rounded-full border py-2 text-center text-sm font-semibold transition-colors ${
                  lang === "hi" ? "border-ink bg-ink text-paper" : "border-line bg-cream/60 text-ink hover:border-ink"
                }`}
              >
                हिंदी
              </Link>
            </div>
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
            <h2 className="font-display text-xl text-ink">{t(lang, "demoAccount")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">{t(lang, "demoAccountSub")}</p>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {(["guest", "meena", "dhawal"] as PersonaId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPersonaId(id)}
                  className={`press-tactile rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${
                    personaId === id
                      ? "border-chilli bg-chilli text-paper"
                      : "border-line bg-cream/60 text-ink hover:border-ink"
                  }`}
                >
                  {PERSONAS[id].name}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
            <h2 className="font-display text-xl text-ink">{t(lang, "aiSettingsTitle")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">{t(lang, "aiSettingsSub")}</p>
            <div className="mt-4 flex gap-1 rounded-full border border-line bg-cream p-1 text-xs font-semibold">
              {(
                [
                  ["default", "aiModeDefault"],
                  ["byok", "aiModeBYOK"],
                  ["cli", "aiModeCLI"],
                ] as const
              ).map(([m, labelKey]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setAiSettings({ ...aiSettings, mode: m })}
                  className={`flex-1 rounded-full py-1.5 transition-colors ${
                    aiSettings.mode === m ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {t(lang, labelKey)}
                </button>
              ))}
            </div>

            {aiSettings.mode === "byok" && (
              <div className="mt-4 space-y-2.5 text-sm">
                <select
                  value={aiSettings.provider}
                  onChange={(e) => setAiSettings({ ...aiSettings, provider: e.target.value as LLMProviderId })}
                  className="h-10 w-full rounded-xl border border-line bg-cream/50 px-3 font-medium text-ink outline-none focus:border-chilli focus:bg-paper"
                >
                  <option value="gemini">Google Gemini (default: gemini-2.0-flash)</option>
                  <option value="anthropic">Anthropic Claude (default: claude-3-5-haiku)</option>
                  <option value="openai">OpenAI (default: gpt-4o-mini)</option>
                  <option value="grok">xAI Grok (default: grok-3-mini)</option>
                  <option value="custom">Custom OpenAI-compatible (OpenRouter / Ollama / proxy)</option>
                </select>
                <input
                  type="password"
                  autoComplete="off"
                  value={aiSettings.apiKey}
                  onChange={(e) => setAiSettings({ ...aiSettings, apiKey: e.target.value })}
                  placeholder="Paste your API key"
                  className="h-10 w-full rounded-xl border border-line bg-cream/50 px-3 outline-none focus:border-chilli focus:bg-paper"
                />
                <input
                  type="text"
                  value={aiSettings.model}
                  onChange={(e) => setAiSettings({ ...aiSettings, model: e.target.value })}
                  placeholder="Optional model override"
                  className="h-10 w-full rounded-xl border border-line bg-cream/50 px-3 outline-none focus:border-chilli focus:bg-paper"
                />
                {aiSettings.provider === "custom" && (
                  <input
                    type="url"
                    value={aiSettings.baseUrl}
                    onChange={(e) => setAiSettings({ ...aiSettings, baseUrl: e.target.value })}
                    placeholder="Base URL (e.g. https://openrouter.ai/api/v1)"
                    className="h-10 w-full rounded-xl border border-line bg-cream/50 px-3 outline-none focus:border-chilli focus:bg-paper"
                  />
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <p className="text-xs leading-relaxed text-ink-soft">{t(lang, "aiKeyPrivacy")}</p>
                  {aiSettings.apiKey && (
                    <button
                      type="button"
                      onClick={() => setAiSettings({ ...aiSettings, apiKey: "" })}
                      className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-semibold text-chilli hover:border-chilli"
                    >
                      {t(lang, "aiClearKey")}
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiSettings.mode === "cli" && (
              <div className="mt-4 space-y-4 text-sm">
                <div>
                  <p className="text-xs leading-relaxed text-ink-soft">{t(lang, "connectorsSub")}</p>
                  {!connectorsEnabled && (
                    <p className="mt-2.5 rounded-xl border border-turmeric/40 bg-turmeric-soft px-3.5 py-2.5 text-xs leading-relaxed text-ink">
                      {t(lang, "aiCliHostedNote")}
                    </p>
                  )}
                </div>

                {connectorsEnabled && connectors.length > 0 && (
                  <div className="space-y-2.5">
                    {connectors.map((c) => {
                      const active = aiSettings.cli === c.id;
                      const busy = connectorBusy === c.id;
                      const pendingLogin = loginSession?.connectorId === c.id && loginSession.started;
                      const dotClass = c.authenticated
                        ? "bg-leaf"
                        : c.installed
                          ? "bg-turmeric"
                          : "bg-line-strong";
                      const statusLabel = c.authenticated
                        ? t(lang, "connectorConnected")
                        : c.installed
                          ? t(lang, "connectorSignInNeeded")
                          : t(lang, "connectorNotInstalled");

                      return (
                        <div
                          key={c.id}
                          className={`rounded-xl border p-3.5 transition-colors ${
                            active && c.authenticated
                              ? "border-leaf/60 bg-leaf-soft/35"
                              : "border-line bg-cream/40"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
                                <span className="font-semibold text-ink">{c.name}</span>
                                <span className="text-[0.68rem] text-ink-soft">{c.plan}</span>
                              </div>
                              <p className="mt-0.5 text-[0.72rem] text-ink-soft">
                                {statusLabel}
                                {c.version ? ` · ${c.version}` : ""}
                                {c.authDetail && c.authDetail !== statusLabel ? ` — ${c.authDetail}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {c.installed && c.authenticated && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setAiSettings({ ...aiSettings, cli: c.id })}
                                  className={`press-tactile h-8 rounded-full px-3.5 text-xs font-semibold ${
                                    active
                                      ? "bg-leaf text-paper"
                                      : "border border-leaf bg-paper text-leaf hover:bg-leaf-soft"
                                  }`}
                                >
                                  {active ? t(lang, "connectorActive") : t(lang, "connectorUse")}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleTestConnector(c)}
                                  className="press-tactile h-8 rounded-full border border-line-strong bg-paper px-3 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
                                >
                                  {t(lang, "connectorTest")}
                                </button>
                                {c.supportsLogout && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDisconnect(c)}
                                    className="press-tactile h-8 rounded-full border border-line px-3 text-xs font-semibold text-chilli hover:border-chilli disabled:opacity-50"
                                  >
                                    {t(lang, "connectorDisconnect")}
                                  </button>
                                )}
                              </>
                            )}

                            {c.installed && !c.authenticated && (
                              <>
                                {c.supportsWebLogin ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleConnect(c)}
                                    className="press-tactile h-8 rounded-full bg-chilli px-4 text-xs font-semibold text-paper hover:bg-chilli-dark disabled:opacity-50"
                                  >
                                    {t(lang, "connectorConnect")}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => copyCmd(c.loginCmd)}
                                    className="press-tactile font-mono-num h-8 rounded-full border border-ink bg-paper px-3 text-[0.7rem] font-semibold text-ink hover:bg-ink hover:text-paper"
                                  >
                                    {copiedCmd === c.loginCmd ? "Copied" : `${t(lang, "connectorCopyCmd")}: ${c.loginCmd}`}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleTestConnector(c)}
                                  className="press-tactile h-8 rounded-full border border-line-strong bg-paper px-3 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
                                >
                                  {t(lang, "connectorTest")}
                                </button>
                              </>
                            )}

                            {!c.installed && (
                              <button
                                type="button"
                                onClick={() => copyCmd(c.installCmd)}
                                className="press-tactile font-mono-num max-w-full truncate rounded-lg border border-line bg-paper px-2.5 py-1.5 text-left text-[0.68rem] text-ink-soft hover:border-ink hover:text-ink"
                              >
                                {copiedCmd === c.installCmd ? "Copied install command" : c.installCmd}
                              </button>
                            )}
                          </div>

                          {pendingLogin && loginSession && (
                            <div className="mt-3 space-y-2 rounded-lg border border-turmeric/50 bg-turmeric-soft p-3 text-xs">
                              <p className="font-semibold text-ink">{t(lang, "connectorWaitingAuth")}</p>
                              {loginSession.authUrl && (
                                <a
                                  href={loginSession.authUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="press-tactile inline-flex h-8 items-center gap-1.5 rounded-full bg-chilli px-4 text-xs font-semibold text-paper hover:bg-chilli-dark"
                                >
                                  {t(lang, "connectorOpenLogin")}
                                  <Icon name="chevron-right" size={14} />
                                </a>
                              )}
                              {loginSession.deviceCode && (
                                <p className="font-mono-num text-xs text-ink">
                                  Code: <strong className="rounded bg-paper px-2 py-0.5">{loginSession.deviceCode}</strong>
                                </p>
                              )}
                              {!loginSession.authUrl && (
                                <p className="text-ink-soft">{loginSession.message}</p>
                              )}
                              {loginSession.acceptsCode && (
                                <form
                                  onSubmit={(e) => void handleSubmitCode(c, e)}
                                  className="mt-2 space-y-2 border-t border-turmeric/35 pt-2.5"
                                >
                                  <p className="text-ink-soft">{t(lang, "connectorCodeHint")}</p>
                                  <div className="flex flex-col gap-2 sm:flex-row">
                                    <input
                                      type="text"
                                      autoComplete="off"
                                      value={authCode}
                                      onChange={(e) => setAuthCode(e.target.value)}
                                      placeholder={t(lang, "connectorCodePlaceholder")}
                                      className="font-mono-num h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-paper px-3 text-xs text-ink outline-none focus:border-chilli"
                                    />
                                    <button
                                      type="submit"
                                      disabled={submittingCode || !authCode.trim()}
                                      className="press-tactile h-9 shrink-0 rounded-full bg-chilli px-4 text-xs font-semibold text-paper hover:bg-chilli-dark disabled:opacity-50"
                                    >
                                      {submittingCode ? "Verifying..." : t(lang, "connectorSubmitCode")}
                                    </button>
                                  </div>
                                </form>
                              )}
                            </div>
                          )}

                          {connectorNotice[c.id] && (
                            <p
                              className={`mt-3 rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                                connectorNotice[c.id].kind === "error"
                                  ? "border-chilli/40 bg-chilli-soft text-chilli"
                                  : "border-leaf/30 bg-leaf-soft text-leaf"
                              }`}
                            >
                              {connectorNotice[c.id].text}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <details className="rounded-xl border border-line bg-cream/30 px-3.5 py-2.5">
                  <summary className="cursor-pointer text-xs font-semibold text-ink-soft hover:text-ink">
                    {t(lang, "connectorAdvancedBridge")}
                  </summary>
                  <div className="mt-3 space-y-2.5">
                    <p className="text-xs leading-relaxed text-ink-soft">{t(lang, "bridgeSub")}</p>
                    <input
                      type="url"
                      value={aiSettings.bridgeUrl ?? "http://127.0.0.1:43115"}
                      onChange={(e) => setAiSettings({ ...aiSettings, bridgeUrl: e.target.value })}
                      placeholder="http://127.0.0.1:43115"
                      className="font-mono-num h-10 w-full rounded-xl border border-line bg-paper px-3 text-xs outline-none focus:border-chilli"
                    />
                    <input
                      type="password"
                      autoComplete="off"
                      value={aiSettings.bridgeToken ?? ""}
                      onChange={(e) => setAiSettings({ ...aiSettings, bridgeToken: e.target.value })}
                      placeholder="Pairing token (phb_...)"
                      className="font-mono-num h-10 w-full rounded-xl border border-line bg-paper px-3 text-xs outline-none focus:border-chilli"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleTestBridge()}
                        disabled={bridgeStatus === "checking"}
                        className="press-tactile h-9 rounded-full border border-ink bg-paper px-4 text-xs font-semibold text-ink hover:bg-ink hover:text-paper disabled:opacity-60"
                      >
                        {t(lang, "bridgeTestBtn")}
                      </button>
                      {bridgeStatus === "ok" && (
                        <span className="text-xs font-semibold text-leaf">
                          {t(lang, "bridgeConnected")} · {bridgeClis.length > 0 ? bridgeClis.join(", ") : "0 CLIs"}
                        </span>
                      )}
                      {bridgeStatus === "error" && (
                        <span className="text-xs font-medium text-chilli">
                          {bridgeErr || t(lang, "bridgeError")}
                        </span>
                      )}
                    </div>
                  </div>
                </details>
              </div>
            )}
          </div>
        </aside>

        <section className="reveal reveal-delay-2 mt-8 min-w-0 lg:col-span-7 lg:mt-0">
          {toast && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-leaf/30 bg-leaf-soft px-4 py-2.5 text-sm font-medium text-leaf">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss"
                className="text-leaf/70 hover:text-leaf"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
          )}

          <div className="flex gap-6 overflow-x-auto border-b border-line text-sm font-semibold">
            {(
              [
                ["submissions", "tabSubmissions", submissions.length],
                ["edits", "tabEdits", edits.length],
                ["moderation", "tabModeration", pendingSubs.length + reports.length],
              ] as const
            ).map(([key, labelKey, count]) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setParams({ tab: key }, { replace: true })}
                  className={`relative shrink-0 pb-3 transition-colors ${
                    active ? "text-ink" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <span>{t(lang, labelKey)}</span>
                  {count > 0 && (
                    <span className="font-mono-num ml-1.5 rounded-full bg-cream-deep px-2 py-0.5 text-[0.7rem] text-ink">
                      {count}
                    </span>
                  )}
                  {active && (
                    <span
                      className="absolute right-0 bottom-0 left-0 h-[2px] bg-chilli"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {tab === "submissions" && (
            <div className="mt-5 space-y-3">
              {submissions.length === 0 ? (
                <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper/60 p-8 text-center text-sm text-ink-soft">
                  {t(lang, "noSubmissions")}
                </p>
              ) : (
                submissions.map((sub) => (
                  <div key={sub.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-display text-xl text-ink">{tx(lang, sub.recipe.title)}</p>
                        <p className="mt-0.5 text-xs text-ink-soft">by {sub.authorName}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] ${
                          sub.status === "published"
                            ? "bg-leaf-soft text-leaf"
                            : sub.status === "in_review"
                              ? "bg-turmeric-soft text-ink"
                              : "bg-chilli-soft text-chilli"
                        }`}
                      >
                        {sub.status.replace("_", " ")}
                      </span>
                    </div>
                    {sub.reviewNote && (
                      <p className="mt-2.5 text-sm leading-relaxed text-ink-soft">{sub.reviewNote}</p>
                    )}
                    {sub.status === "published" && (
                      <Link
                        to={href(lang, `/recipe/${sub.recipe.slug}`)}
                        className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-chilli underline underline-offset-4 hover:text-chilli-dark"
                      >
                        Open live recipe
                        <Icon name="chevron-right" size={15} />
                      </Link>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "edits" && (
            <div className="mt-5 space-y-4">
              {edits.length === 0 ? (
                <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper/60 p-8 text-center text-sm text-ink-soft">
                  {t(lang, "noEdits")}
                </p>
              ) : (
                edits.map((ed) => (
                  <div key={ed.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-display text-xl text-ink">{tx(lang, ed.recipeTitle)}</p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                          Proposed by {ed.proposerName} · Owner: {ed.ownerName}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] ${
                          ed.status === "approved"
                            ? "bg-leaf-soft text-leaf"
                            : ed.status === "escalated"
                              ? "bg-chilli-soft text-chilli"
                              : ed.status === "pending"
                                ? "bg-turmeric-soft text-ink"
                                : "bg-cream-deep text-ink-soft"
                        }`}
                      >
                        {ed.status}
                      </span>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-ink">{ed.reason}</p>
                    <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                      <div className="rounded-xl border border-line bg-cream/60 p-3.5">
                        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                          {t(lang, "beforeLabel")}
                        </p>
                        <p className="font-mono-num mt-1.5 font-semibold text-ink">
                          Servings: {ed.before.baseServings}
                        </p>
                        <p className="mt-1.5 line-clamp-4 leading-relaxed text-ink-soft">
                          {ed.before.steps[0]?.text[lang]}
                        </p>
                      </div>
                      <div className="rounded-xl border border-leaf/30 bg-leaf-soft p-3.5">
                        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-leaf">
                          {t(lang, "afterLabel")}
                        </p>
                        <p className="font-mono-num mt-1.5 font-semibold text-ink">
                          Servings: {ed.after.baseServings}
                        </p>
                        <p className="mt-1.5 line-clamp-4 leading-relaxed text-ink">
                          {ed.after.steps[0]?.text[lang]}
                        </p>
                      </div>
                    </div>
                    {(ed.status === "pending" || ed.status === "escalated") && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleResolveEdit(ed.id, "approve")}
                          className="press-tactile h-9 rounded-full bg-leaf px-4 text-xs font-semibold text-paper"
                        >
                          {t(lang, "approve")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveEdit(ed.id, "reject")}
                          className="press-tactile h-9 rounded-full border border-line bg-cream/60 px-4 text-xs font-semibold text-ink hover:border-ink"
                        >
                          {t(lang, "reject")}
                        </button>
                        {ed.status === "pending" && (
                          <button
                            type="button"
                            onClick={() => void handleExpire(ed.id)}
                            className="press-tactile h-9 rounded-full border border-turmeric/40 bg-turmeric-soft px-4 text-xs font-semibold text-ink"
                          >
                            {t(lang, "simulate14Days")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "moderation" && (
            <div className="mt-5 space-y-6">
              <section>
                <h3 className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  Pending Submissions ({pendingSubs.length})
                </h3>
                {pendingSubs.length === 0 ? (
                  <p className="mt-2 rounded-[var(--radius-card)] border border-dashed border-line bg-paper/60 p-5 text-sm text-ink-soft">
                    All caught up.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {pendingSubs.map((sub) => (
                      <div key={sub.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                        <p className="font-display text-xl text-ink">{tx(lang, sub.recipe.title)}</p>
                        <p className="mt-0.5 text-xs text-ink-soft">by {sub.authorName}</p>
                        {sub.safetyWarnings.length > 0 && (
                          <p className="mt-2.5 rounded-lg bg-chilli-soft px-3 py-1.5 text-xs font-semibold text-chilli">
                            {sub.safetyWarnings.length} safety flag(s)
                          </p>
                        )}
                        {sub.duplicates.length > 0 && (
                          <p className="mt-1.5 rounded-lg bg-turmeric-soft px-3 py-1.5 text-xs font-semibold text-ink">
                            Duplicate match: {tx(lang, sub.duplicates[0].title)}
                          </p>
                        )}
                        <input
                          type="text"
                          placeholder="Optional moderator note"
                          value={noteById[sub.id] ?? ""}
                          onChange={(e) => setNoteById({ ...noteById, [sub.id]: e.target.value })}
                          className="mt-3 h-10 w-full rounded-xl border border-line bg-cream/40 px-3 text-xs outline-none focus:border-chilli focus:bg-paper"
                        />
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleModSub(sub.id, "publish")}
                            className="press-tactile h-9 rounded-full bg-leaf px-4 text-xs font-semibold text-paper"
                          >
                            {t(lang, "approve")}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleModSub(sub.id, "needs_changes")}
                            className="press-tactile h-9 rounded-full bg-turmeric-soft px-4 text-xs font-semibold text-ink"
                          >
                            {t(lang, "needsChanges")}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleModSub(sub.id, "reject")}
                            className="press-tactile h-9 rounded-full bg-chilli-soft px-4 text-xs font-semibold text-chilli"
                          >
                            {t(lang, "reject")}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <h3 className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  Open Edits ({pendingEdits.length})
                </h3>
                <div className="mt-3 space-y-2.5">
                  {pendingEdits.map((ed) => (
                    <div key={ed.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-4 text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-lg text-ink">{tx(lang, ed.recipeTitle)}</span>
                        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-chilli">
                          {ed.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-soft">{ed.reason}</p>
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleResolveEdit(ed.id, "approve")}
                          className="press-tactile h-8 rounded-full bg-leaf px-3.5 text-xs font-semibold text-paper"
                        >
                          {t(lang, "approve")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveEdit(ed.id, "reject")}
                          className="press-tactile h-8 rounded-full border border-line bg-cream/60 px-3.5 text-xs font-semibold text-ink hover:border-ink"
                        >
                          {t(lang, "reject")}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  Open Reports ({reports.length})
                </h3>
                {reports.length === 0 ? (
                  <p className="mt-2 rounded-[var(--radius-card)] border border-dashed border-line bg-paper/60 p-5 text-sm text-ink-soft">
                    {t(lang, "noReports")}
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {reports.map((rep) => (
                      <div key={rep.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-4 text-sm">
                        <p className="font-display text-lg text-ink">{tx(lang, rep.recipeTitle)}</p>
                        <p className="mt-0.5 text-xs font-semibold text-chilli">
                          {rep.reason} · by {rep.reporterName}
                        </p>
                        {rep.details && <p className="mt-1.5 text-xs text-ink-soft">{rep.details}</p>}
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReportAction(rep.id, "dismiss")}
                            className="press-tactile h-8 rounded-full bg-leaf px-3.5 text-xs font-semibold text-paper"
                          >
                            {t(lang, "dismissReport")}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReportAction(rep.id, "hide")}
                            className="press-tactile h-8 rounded-full bg-chilli-soft px-3.5 text-xs font-semibold text-chilli"
                          >
                            {t(lang, "keepHidden")}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
