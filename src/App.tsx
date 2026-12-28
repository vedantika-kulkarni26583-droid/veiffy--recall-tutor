import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Download,
  History,
  Lock,
  Moon,
  Sun,
  Unlock,
} from "lucide-react";
import { TutorWorkspace } from "./components/TutorWorkspace.tsx";
import { MemoriesLedger } from "./components/MemoriesLedger.tsx";
import { AuditLogView } from "./components/AuditLogView.tsx";
import { PortabilityView } from "./components/PortabilityView.tsx";
import type { VaultStatus } from "./components/PortabilityView.tsx";
import { VaultModal } from "./components/VaultModal.tsx";
import type { VaultModalMode } from "./components/VaultModal.tsx";
import { SessionHistoryDrawer } from "./components/SessionHistoryDrawer.tsx";
import {
  createVaultKeyAndEnvelope,
  decryptVaultEnvelope,
  encryptWithVaultKey,
  isWebCryptoAvailable,
  loadVaultEnvelope,
  VAULT_STORAGE_KEY,
} from "./lib/vaultCrypto.ts";
import {
  applyImportedState,
  computeMetrics,
  createBlankState,
  createId,
  createSampleState,
  packMemories,
  recordExportEvent,
  recordManualMemoryCreate,
  recordManualMemoryDelete,
  recordManualMemoryRestore,
  recordManualMemoryUpdate,
  validateImportedState,
} from "./lib/memoryEngine.ts";
import type {
  ChatSession,
  ChatTurn,
  MemoryScope,
  TutorResponsePayload,
  TutorState,
} from "./types/memory.ts";
import { DEFAULT_TOKEN_BUDGET_CHARS } from "./types/memory.ts";

type ActiveTab = "tutor" | "memories" | "audit" | "portability";
type ThemeMode = "light" | "dark";

const STORAGE_STATE_KEY = "recall_tutor_state_v1";
const STORAGE_BUDGET_KEY = "recall_tutor_budget_v1";
const STORAGE_TURNS_KEY = "recall_tutor_turns_v1";
const STORAGE_SESSIONS_KEY = "recall_tutor_sessions_v1";
const STORAGE_THEME_KEY = "veiffy_theme_v1";
const MAX_SAVED_SESSIONS = 30;

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // Ignore storage read error
  }
  return "light";
}

function loadInitialState(): TutorState {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) {
      const validated = validateImportedState(JSON.parse(raw));
      if (validated.ok) return validated.state;
    }
  } catch {
    // Fall back to sample student state
  }
  return createSampleState();
}

function loadInitialBudget(): number {
  try {
    const raw = localStorage.getItem(STORAGE_BUDGET_KEY);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 80 && num <= 4000) {
      return Math.round(num);
    }
  } catch {
    // Ignore storage read error
  }
  return DEFAULT_TOKEN_BUDGET_CHARS;
}

function loadInitialTurns(): ChatTurn[] {
  try {
    const raw = localStorage.getItem(STORAGE_TURNS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(-40);
    }
  } catch {
    // Ignore storage read error
  }
  return [];
}

function loadInitialSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.slice(0, MAX_SAVED_SESSIONS);
      }
    }
  } catch {
    // Ignore storage read error
  }
  return [];
}

function deriveSessionTitle(turns: ChatTurn[]): string {
  const firstUser = turns.find((t) => t.role === "user" && t.content.trim());
  if (!firstUser) return "Untitled session";
  const singleLine = firstUser.content.trim().replace(/\s+/g, " ");
  return singleLine.length > 48
    ? `${singleLine.slice(0, 48).trim()}...`
    : singleLine;
}

function upsertSession(
  sessions: ChatSession[],
  sessionId: string,
  turns: ChatTurn[],
): ChatSession[] {
  if (turns.length === 0) return sessions;
  const nowIso = new Date().toISOString();
  const title = deriveSessionTitle(turns);
  const trimmedTurns = turns.slice(-40);
  const existing = sessions.find((s) => s.id === sessionId);

  const updated: ChatSession = existing
    ? {
        ...existing,
        title,
        updated_at: nowIso,
        turns: trimmedTurns,
      }
    : {
        id: sessionId,
        title,
        created_at: turns[0]?.timestamp || nowIso,
        updated_at: nowIso,
        turns: trimmedTurns,
      };

  const rest = sessions.filter((s) => s.id !== sessionId);
  return [updated, ...rest].slice(0, MAX_SAVED_SESSIONS);
}

const NAV_TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: "tutor", label: "Tutor" },
  { id: "memories", label: "Memories" },
  { id: "audit", label: "Audit Log" },
  { id: "portability", label: "Portability" },
];

function clearPlaintextStorage() {
  try {
    localStorage.removeItem(STORAGE_STATE_KEY);
    localStorage.removeItem(STORAGE_BUDGET_KEY);
    localStorage.removeItem(STORAGE_TURNS_KEY);
    localStorage.removeItem(STORAGE_SESSIONS_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export default function App() {
  const initialVaultExists = useMemo(() => loadVaultEnvelope() !== null, []);
  const cryptoSupported = useMemo(() => isWebCryptoAvailable(), []);

  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [activeTab, setActiveTab] = useState<ActiveTab>("tutor");
  const [vaultStatus, setVaultStatus] = useState<VaultStatus>(() =>
    initialVaultExists ? "locked" : "guest",
  );
  const [tutorState, setTutorState] = useState<TutorState>(() =>
    initialVaultExists ? createBlankState("guest") : loadInitialState(),
  );
  const [tokenBudgetChars, setTokenBudgetChars] = useState<number>(() =>
    initialVaultExists ? DEFAULT_TOKEN_BUDGET_CHARS : loadInitialBudget(),
  );
  const [turns, setTurns] = useState<ChatTurn[]>(() =>
    initialVaultExists ? [] : loadInitialTurns(),
  );
  const [sessions, setSessions] = useState<ChatSession[]>(() =>
    initialVaultExists ? [] : loadInitialSessions(),
  );
  const [activeSessionId, setActiveSessionId] = useState<string>(() =>
    createId("ses"),
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [vaultModalMode, setVaultModalMode] = useState<VaultModalMode>("create");
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const vaultKeyRef = useRef<CryptoKey | null>(null);
  const vaultSaltRef = useRef<string>("");
  const vaultIterationsRef = useRef<number>(210_000);
  const saveSeqRef = useRef<number>(0);

  // Sync Tailwind v4 .dark class synchronously before paint
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Seed legacy active thread into session history on first load if needed
  useEffect(() => {
    if (turns.length === 0) return;
    setSessions((prev) => upsertSession(prev, activeSessionId, turns));
  }, [turns, activeSessionId]);

  // Persist plaintext only in guest mode (never when an encrypted vault exists)
  useEffect(() => {
    if (vaultStatus !== "guest") return;
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(tutorState));
    } catch {
      // Ignore quota errors
    }
  }, [tutorState, vaultStatus]);

  useEffect(() => {
    if (vaultStatus !== "guest") return;
    try {
      localStorage.setItem(STORAGE_BUDGET_KEY, String(tokenBudgetChars));
    } catch {
      // Ignore quota errors
    }
  }, [tokenBudgetChars, vaultStatus]);

  useEffect(() => {
    if (vaultStatus !== "guest") return;
    try {
      localStorage.setItem(STORAGE_TURNS_KEY, JSON.stringify(turns.slice(-40)));
    } catch {
      // Ignore quota errors
    }
  }, [turns, vaultStatus]);

  useEffect(() => {
    if (vaultStatus !== "guest") return;
    try {
      localStorage.setItem(
        STORAGE_SESSIONS_KEY,
        JSON.stringify(sessions.slice(0, MAX_SAVED_SESSIONS)),
      );
    } catch {
      // Ignore quota errors
    }
  }, [sessions, vaultStatus]);

  // Encrypt all stored data with fresh IV on every change while vault is unlocked
  useEffect(() => {
    if (vaultStatus !== "unlocked" || !vaultKeyRef.current) return;
    const key = vaultKeyRef.current;
    const saltB64 = vaultSaltRef.current;
    const iterations = vaultIterationsRef.current;
    const seq = ++saveSeqRef.current;

    void (async () => {
      try {
        const envelope = await encryptWithVaultKey(key, saltB64, iterations, {
          tutorState,
          turns: turns.slice(-40),
          tokenBudgetChars,
          sessions: sessions.slice(0, MAX_SAVED_SESSIONS),
        });
        if (seq !== saveSeqRef.current) return;
        localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
      } catch {
        // Ignore encryption/quota failure without leaking plaintext
      }
    })();
  }, [tutorState, tokenBudgetChars, turns, sessions, vaultStatus]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((current) => (current === msg ? null : current));
    }, 2800);
  };

  const packedReport = useMemo(
    () => packMemories(tutorState.memories, tokenBudgetChars),
    [tutorState.memories, tokenBudgetChars],
  );

  const metrics = useMemo(
    () => computeMetrics(tutorState, tokenBudgetChars),
    [tutorState, tokenBudgetChars],
  );

  const latestPayload = useMemo<TutorResponsePayload | null>(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const payload = turns[i].response_payload;
      if (payload) return payload;
    }
    return null;
  }, [turns]);

  const handleSendMessage = async (message: string) => {
    const nowIso = new Date().toISOString();
    const userTurn: ChatTurn = {
      id: createId("msg"),
      role: "user",
      content: message,
      timestamp: nowIso,
      token_budget_chars: tokenBudgetChars,
    };

    const previousAuditCount = tutorState.audit_log.length;
    const recentHistory = turns
      .filter((t) => !t.error)
      .slice(-8)
      .map((t) => ({ role: t.role, content: t.content }));

    setTurns((prev) => [...prev, userTurn]);
    setIsSending(true);

    try {
      const response = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentState: tutorState,
          tokenBudgetChars,
          userMessage: message,
          recentHistory,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `Request failed (${response.status})`);
      }

      const payload = data as TutorResponsePayload;
      setTutorState(payload.state);

      const newAuditEntries = payload.state.audit_log
        .slice(previousAuditCount)
        .map((e) => ({
          action: e.action,
          key: e.key,
          summary: e.summary,
        }));

      const assistantTurn: ChatTurn = {
        id: createId("msg"),
        role: "assistant",
        content: payload.tutor_reply,
        timestamp: new Date().toISOString(),
        token_budget_chars: tokenBudgetChars,
        response_payload: payload,
        applied_actions: newAuditEntries,
      };
      setTurns((prev) => [...prev, assistantTurn]);
    } catch (err) {
      const messageText =
        err instanceof Error ? err.message : "Failed to reach tutor server.";
      setTurns((prev) => [
        ...prev,
        {
          id: createId("msg"),
          role: "assistant",
          content: "",
          timestamp: new Date().toISOString(),
          error: messageText,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleNewSession = () => {
    if (turns.length > 0) {
      setSessions((prev) => upsertSession(prev, activeSessionId, turns));
    }
    setTurns([]);
    setActiveSessionId(createId("ses"));
    setActiveTab("tutor");
  };

  const handleSelectSession = (sessionId: string) => {
    const target = sessions.find((s) => s.id === sessionId);
    if (!target) return;
    setActiveSessionId(target.id);
    setTurns(target.turns);
    setActiveTab("tutor");
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (sessionId === activeSessionId) {
      setTurns([]);
      setActiveSessionId(createId("ses"));
    }
  };

  const handleExportJson = () => {
    const nextState = recordExportEvent(tutorState);
    setTutorState(nextState);
    const blob = new Blob([JSON.stringify(nextState, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const safeUserSlug =
      nextState.user_id.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 64) ||
      "student";
    link.download = `veiffy-${safeUserSlug}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showNotice("Exported portable state JSON and logged export event.");
  };

  const handleImportState = (incoming: TutorState, mode: "replace" | "merge") => {
    const next = applyImportedState(tutorState, incoming, mode);
    setTutorState(next);
    showNotice(
      mode === "merge"
        ? "Merged imported memories and logged import event."
        : "Replaced snapshot with imported state JSON.",
    );
  };

  const handleAddMemory = (input: {
    key: string;
    scope: MemoryScope;
    content: string;
    confidence: number;
  }) => {
    setTutorState((prev) => recordManualMemoryCreate(prev, input));
    showNotice(`Saved durable memory "${input.key}".`);
  };

  const handleUpdateMemory = (
    id: string,
    updates: { content?: string; scope?: MemoryScope; confidence?: number },
  ) => {
    setTutorState((prev) => recordManualMemoryUpdate(prev, id, updates));
    showNotice("Updated memory and appended audit entry.");
  };

  const handleDeleteMemory = (id: string) => {
    setTutorState((prev) => recordManualMemoryDelete(prev, id));
    showNotice("Marked memory deleted and logged event.");
  };

  const handleRestoreMemory = (id: string) => {
    setTutorState((prev) => recordManualMemoryRestore(prev, id));
    showNotice("Restored memory to active status.");
  };

  const handleChangeUserId = (nextUserId: string) => {
    setTutorState((prev) => ({
      ...prev,
      user_id: nextUserId,
    }));
  };

  const handleResetSample = () => {
    setTutorState(createSampleState());
    handleNewSession();
    showNotice("Loaded sample student memory state.");
  };

  const handleStartBlank = () => {
    setTutorState(createBlankState(tutorState.user_id));
    handleNewSession();
    showNotice("Started a blank student memory state.");
  };

  const handleOpenCreateVault = () => {
    setVaultModalMode("create");
    setVaultModalOpen(true);
  };

  const handleOpenUnlockVault = () => {
    setVaultModalMode("unlock");
    setVaultModalOpen(true);
  };

  const handleCreateVault = async (passphrase: string) => {
    const { key, saltB64, iterations, envelope } =
      await createVaultKeyAndEnvelope(passphrase, {
        tutorState,
        turns: turns.slice(-40),
        tokenBudgetChars,
        sessions: sessions.slice(0, MAX_SAVED_SESSIONS),
      });
    vaultKeyRef.current = key;
    vaultSaltRef.current = saltB64;
    vaultIterationsRef.current = iterations;
    saveSeqRef.current += 1;
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
    clearPlaintextStorage();
    setVaultStatus("unlocked");
    setBannerDismissed(true);
    showNotice("Vault encrypted with AES-256-GCM. Passphrase is never stored.");
  };

  const handleUnlockVault = async (passphrase: string) => {
    const envelope = loadVaultEnvelope();
    if (!envelope) {
      throw new Error("No encrypted vault was found in this browser.");
    }
    let decrypted: Awaited<ReturnType<typeof decryptVaultEnvelope>>;
    try {
      decrypted = await decryptVaultEnvelope(envelope, passphrase);
    } catch {
      throw new Error("Incorrect passphrase. Please try again.");
    }

    const validated = validateImportedState(decrypted.data.tutorState);
    if (!validated.ok) {
      throw new Error("Decrypted vault data is corrupted or invalid.");
    }

    vaultKeyRef.current = decrypted.key;
    vaultSaltRef.current = envelope.salt;
    vaultIterationsRef.current = envelope.iterations;
    saveSeqRef.current += 1;

    setTutorState(validated.state);
    const restoredTurns = Array.isArray(decrypted.data.turns)
      ? decrypted.data.turns.slice(-40)
      : [];
    setTurns(restoredTurns);
    setSessions(
      Array.isArray(decrypted.data.sessions)
        ? decrypted.data.sessions.slice(0, MAX_SAVED_SESSIONS)
        : [],
    );
    setActiveSessionId(createId("ses"));

    const budget = Number(decrypted.data.tokenBudgetChars);
    setTokenBudgetChars(
      Number.isFinite(budget) && budget >= 80 && budget <= 4000
        ? Math.round(budget)
        : DEFAULT_TOKEN_BUDGET_CHARS,
    );
    setVaultStatus("unlocked");
    setBannerDismissed(true);
    showNotice("Vault unlocked. Memories decrypted into memory.");
  };

  const handleLockVault = () => {
    vaultKeyRef.current = null;
    vaultSaltRef.current = "";
    saveSeqRef.current += 1;
    clearPlaintextStorage();
    setTutorState(createBlankState("guest"));
    setTurns([]);
    setSessions([]);
    setActiveSessionId(createId("ses"));
    setTokenBudgetChars(DEFAULT_TOKEN_BUDGET_CHARS);
    setVaultStatus("locked");
    setBannerDismissed(false);
    setVaultModalMode("unlock");
    setVaultModalOpen(true);
    showNotice("Vault locked. In-memory key and plaintext cleared.");
  };

  const handleDeleteAllData = () => {
    vaultKeyRef.current = null;
    vaultSaltRef.current = "";
    saveSeqRef.current += 1;
    try {
      localStorage.removeItem(VAULT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    clearPlaintextStorage();
    setTutorState(createBlankState("student_001"));
    setTurns([]);
    setSessions([]);
    setActiveSessionId(createId("ses"));
    setTokenBudgetChars(DEFAULT_TOKEN_BUDGET_CHARS);
    setVaultStatus("guest");
    setBannerDismissed(true);
    showNotice("Deleted all stored memories and vault data from this browser.");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#111827] dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      {/* Top Bar Contract: Brand wordmark — 4 concise nav links — compact corner actions */}
      <header className="sticky top-0 z-30 bg-white dark:bg-[#0F172A] border-b border-[#E5E7EB] dark:border-[#1E293B]">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-6">
          <a
            href="#tutor"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("tutor");
            }}
            className="font-brand text-[21px] font-extrabold tracking-tight bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#DB2777] dark:from-[#60A5FA] dark:via-[#A78BFA] dark:to-[#F472B6] bg-clip-text text-transparent hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            Veiffy
          </a>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-6 overflow-x-auto"
          >
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-14 inline-flex items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? "text-[#111827] dark:text-[#F1F5F9]"
                      : "text-[#525B6B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1D4ED8] dark:bg-[#60A5FA]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label="Open past sessions history"
              title="Past sessions"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[13px] font-medium text-[#374151] dark:text-[#E2E8F0] hover:bg-[#F3F4F6] dark:hover:bg-[#334155] transition-colors whitespace-nowrap shrink-0"
            >
              <History className="w-4 h-4" />
              <span className="hidden sm:inline">Sessions</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setTheme((prev) => (prev === "dark" ? "light" : "dark"))
              }
              aria-label={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              title={theme === "dark" ? "Light mode" : "Dark mode"}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5E7EB] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#374151] dark:text-[#FBBF24] hover:bg-[#F3F4F6] dark:hover:bg-[#334155] transition-colors shrink-0"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111827] hover:bg-[#1F2937] dark:bg-[#F1F5F9] dark:text-[#0F172A] dark:hover:bg-white text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>
      </header>

      {vaultStatus === "locked" && !bannerDismissed && (
        <div
          role="region"
          aria-label="Encrypted vault notice"
          className="bg-[#FFFBEB] dark:bg-[#451A03]/45 border-b border-[#FDE68A] dark:border-[#92400E] text-[#92400E] dark:text-[#FDE68A] text-[13px] px-6 py-2.5 flex flex-wrap items-center justify-center gap-3"
        >
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              Encrypted vault found in this browser. Unlock to load your saved
              memories, or continue as a guest.
            </span>
          </span>
          <div className="inline-flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenUnlockVault}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#92400E] text-white text-[12px] font-medium hover:bg-[#78350F] transition-colors whitespace-nowrap"
            >
              <Unlock className="w-3 h-3" />
              <span>Unlock Vault</span>
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-[#1E293B] border border-[#D97706] dark:border-[#F59E0B] text-[#92400E] dark:text-[#FDE68A] text-[12px] font-semibold shadow-sm hover:bg-[#FEF3C7] dark:hover:bg-[#334155] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D97706]/40 transition-colors whitespace-nowrap"
            >
              <span>Continue as guest</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 border-b border-[#BFDBFE] dark:border-[#1D4ED8] text-[#1E3A8A] dark:text-[#BFDBFE] text-[13px] px-6 py-2 text-center"
        >
          {notice}
        </div>
      )}

      <main className="flex-1">
        {activeTab === "tutor" && (
          <TutorWorkspace
            turns={turns}
            isSending={isSending}
            onSendMessage={handleSendMessage}
            onClearChat={handleNewSession}
            packedReport={packedReport}
            latestPayload={latestPayload}
          />
        )}
        {activeTab === "memories" && (
          <MemoriesLedger
            memories={tutorState.memories}
            onAddMemory={handleAddMemory}
            onUpdateMemory={handleUpdateMemory}
            onDeleteMemory={handleDeleteMemory}
            onRestoreMemory={handleRestoreMemory}
          />
        )}
        {activeTab === "audit" && (
          <AuditLogView entries={tutorState.audit_log} />
        )}
        {activeTab === "portability" && (
          <PortabilityView
            state={tutorState}
            tokenBudgetChars={tokenBudgetChars}
            onChangeBudget={setTokenBudgetChars}
            metrics={metrics}
            onChangeUserId={handleChangeUserId}
            onExportJson={handleExportJson}
            onImportState={handleImportState}
            onResetSample={handleResetSample}
            onStartBlank={handleStartBlank}
            vaultStatus={vaultStatus}
            cryptoSupported={cryptoSupported}
            onOpenCreateVault={handleOpenCreateVault}
            onOpenUnlockVault={handleOpenUnlockVault}
            onLockVault={handleLockVault}
            onDeleteAllData={handleDeleteAllData}
          />
        )}
      </main>

      <SessionHistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
      />

      <VaultModal
        open={vaultModalOpen}
        mode={vaultModalMode}
        onClose={() => setVaultModalOpen(false)}
        onCreateVault={handleCreateVault}
        onUnlockVault={handleUnlockVault}
      />
    </div>
  );
}
