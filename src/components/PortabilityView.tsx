import { useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Lock,
  LogOut,
  RotateCcw,
  Trash2,
  Unlock,
  Upload,
} from "lucide-react";
import type { TutorMetrics, TutorState } from "../types/memory.ts";
import { validateImportedState } from "../lib/memoryEngine.ts";
import { BudgetStrip } from "./BudgetStrip.tsx";

export type VaultStatus = "guest" | "unlocked" | "locked";

interface PortabilityViewProps {
  state: TutorState;
  tokenBudgetChars: number;
  onChangeBudget: (next: number) => void;
  metrics: TutorMetrics;
  onChangeUserId: (next: string) => void;
  onExportJson: () => void;
  onImportState: (incoming: TutorState, mode: "replace" | "merge") => void;
  onResetSample: () => void;
  onStartBlank: () => void;
  vaultStatus: VaultStatus;
  cryptoSupported: boolean;
  onOpenCreateVault: () => void;
  onOpenUnlockVault: () => void;
  onLockVault: () => void;
  onDeleteAllData: () => void;
}

export function PortabilityView({
  state,
  tokenBudgetChars,
  onChangeBudget,
  metrics,
  onChangeUserId,
  onExportJson,
  onImportState,
  onResetSample,
  onStartBlank,
  vaultStatus,
  cryptoSupported,
  onOpenCreateVault,
  onOpenUnlockVault,
  onLockVault,
  onDeleteAllData,
}: PortabilityViewProps) {
  const [pasteText, setPasteText] = useState("");
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [importError, setImportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const serializedState = JSON.stringify(state, null, 2);

  const copyState = async () => {
    try {
      await navigator.clipboard.writeText(serializedState);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const processImportText = (rawText: string) => {
    setImportError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      setImportError("Invalid JSON syntax. Please check the pasted payload.");
      return;
    }
    const result = validateImportedState(parsed);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    onImportState(result.state, importMode);
    setPasteText("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      processImportText(content);
    };
    reader.onerror = () => {
      setImportError("Could not read the selected file.");
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#111827] dark:text-[#F1F5F9]">
            Portable State JSON
          </h1>
          <p className="mt-1 text-[14px] text-[#525B6B] dark:text-[#94A3B8]">
            Export or import the full student memory snapshot across models and
            sessions. Every import and export is appended to the audit log.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onResetSample}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D1D5DB] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[13px] font-medium text-[#374151] dark:text-[#E2E8F0] hover:bg-[#F9FAFB] dark:hover:bg-[#1E293B] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load sample</span>
          </button>
          <button
            type="button"
            onClick={onStartBlank}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D1D5DB] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[13px] font-medium text-[#B91C1C] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/40 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Start blank</span>
          </button>
        </div>
      </div>

      {/* Privacy & Vault Section */}
      <section
        aria-label="Privacy and encrypted vault controls"
        className="bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="text-[15px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
              Privacy & Vault
            </h2>
            <span aria-hidden="true" className="text-[#9CA3AF] dark:text-[#475569]">
              ·
            </span>
            <span
              className={`text-[13px] font-medium ${
                vaultStatus === "unlocked"
                  ? "text-[#15803D] dark:text-[#4ADE80]"
                  : vaultStatus === "locked"
                    ? "text-[#B45309] dark:text-[#FBBF24]"
                    : "text-[#525B6B] dark:text-[#94A3B8]"
              }`}
            >
              {vaultStatus === "unlocked"
                ? "Unlocked (AES-256-GCM encrypted)"
                : vaultStatus === "locked"
                  ? "Locked (encrypted snapshot in browser)"
                  : "Guest mode (unencrypted localStorage)"}
            </span>
          </div>
          <p className="text-[13px] text-[#525B6B] dark:text-[#94A3B8]">
            {vaultStatus === "unlocked"
              ? "Every update is encrypted locally with your session key derived via PBKDF2-SHA256. Your raw passphrase is never stored."
              : vaultStatus === "locked"
                ? "Your encrypted vault is untouched in this browser. Temporary guest edits are not saved over it."
                : "Optional: lock your memories behind a local passphrase using PBKDF2 + AES-GCM before saving to localStorage."}
          </p>
          {!cryptoSupported && (
            <p className="text-[12px] text-[#B91C1C] dark:text-[#F87171]">
              Web Crypto API is unavailable in this browser context.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {vaultStatus === "guest" && (
            <button
              type="button"
              disabled={!cryptoSupported}
              onClick={onOpenCreateVault}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13px] font-medium transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Vault</span>
            </button>
          )}

          {vaultStatus === "locked" && (
            <button
              type="button"
              disabled={!cryptoSupported}
              onClick={onOpenUnlockVault}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13px] font-medium transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Unlock Vault</span>
            </button>
          )}

          {vaultStatus === "unlocked" && (
            <button
              type="button"
              onClick={onLockVault}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D1D5DB] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[13px] font-medium text-[#111827] dark:text-[#F1F5F9] hover:bg-[#F9FAFB] dark:hover:bg-[#334155] transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock / Sign Out</span>
            </button>
          )}

          {confirmDelete ? (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  onDeleteAllData();
                }}
                className="px-3 py-2 rounded-lg bg-[#B91C1C] text-white text-[13px] font-medium hover:bg-[#991B1B] transition-colors whitespace-nowrap"
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-2 rounded-lg border border-[#D1D5DB] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[13px] font-medium text-[#374151] dark:text-[#E2E8F0] hover:bg-[#F9FAFB] dark:hover:bg-[#334155] transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#FECACA] dark:border-[#7F1D1D] bg-white dark:bg-[#0F172A] text-[13px] font-medium text-[#B91C1C] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/40 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete All Data</span>
            </button>
          )}
        </div>
      </section>

      {/* Collapsible Debug / Context Info Panel */}
      <section className="bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setDebugOpen((prev) => !prev)}
          aria-expanded={debugOpen}
          aria-controls="debug-context-info-panel"
          className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#F9FAFB] dark:hover:bg-[#1E293B]/60 transition-colors"
        >
          <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
            {debugOpen ? (
              <ChevronDown className="w-4 h-4 text-[#6B7280] dark:text-[#94A3B8]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#6B7280] dark:text-[#94A3B8]" />
            )}
            <span>Debug / Context Info</span>
          </span>
          <span className="text-[12px] text-[#6B7280] dark:text-[#94A3B8] whitespace-nowrap">
            {debugOpen ? "Hide budget & counters" : "Show budget & counters"}
          </span>
        </button>

        {debugOpen && (
          <div
            id="debug-context-info-panel"
            className="border-t border-[#E5E7EB] dark:border-[#1E293B]"
          >
            <BudgetStrip
              embedded
              tokenBudgetChars={tokenBudgetChars}
              onChangeBudget={onChangeBudget}
              metrics={metrics}
              userId={state.user_id}
              onChangeUserId={onChangeUserId}
              sourceModel={state.source_model}
            />
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Current Portable State Snapshot */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E7EB] dark:border-[#1E293B] flex items-center justify-between gap-3">
            <div className="text-[13px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
              Current state snapshot
              <span className="ml-2 font-mono font-normal text-[12px] text-[#6B7280] dark:text-[#94A3B8]">
                {serializedState.length} chars
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyState}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D1D5DB] dark:border-[#334155] text-[12px] font-medium text-[#374151] dark:text-[#E2E8F0] hover:bg-[#F9FAFB] dark:hover:bg-[#1E293B] transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onExportJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-[12px] font-medium text-white transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSON</span>
              </button>
            </div>
          </div>
          <pre className="p-5 max-h-[560px] overflow-auto bg-[#F9FAFB] dark:bg-[#0B1120] text-[12px] font-mono leading-relaxed text-[#1F2937] dark:text-[#CBD5E1] whitespace-pre-wrap break-words">
            {serializedState}
          </pre>
        </section>

        {/* Import Panel */}
        <section className="lg:col-span-5 bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-[15px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
              Import state JSON
            </h2>
            <p className="mt-1 text-[13px] text-[#525B6B] dark:text-[#94A3B8]">
              Paste either a raw state object or a full tutor turn response
              containing a{" "}
              <span className="font-mono text-[#111827] dark:text-[#F1F5F9]">
                state
              </span>{" "}
              key, or upload a{" "}
              <span className="font-mono text-[#111827] dark:text-[#F1F5F9]">
                .json
              </span>{" "}
              file.
            </p>
          </div>

          <div className="space-y-2">
            <span className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
              Import mode
            </span>
            <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] dark:bg-[#1E293B] rounded-lg">
              <button
                type="button"
                onClick={() => setImportMode("merge")}
                className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  importMode === "merge"
                    ? "bg-white text-[#111827] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]"
                    : "text-[#525B6B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                }`}
              >
                Merge & resolve conflicts
              </button>
              <button
                type="button"
                onClick={() => setImportMode("replace")}
                className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  importMode === "replace"
                    ? "bg-white text-[#111827] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]"
                    : "text-[#525B6B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                }`}
              >
                Replace snapshot
              </button>
            </div>
            <p className="text-[12px] text-[#6B7280] dark:text-[#94A3B8]">
              {importMode === "merge"
                ? "Keeps existing memories, resolves same-key conflicts by newest timestamp, and appends unique audit entries."
                : "Loads the imported memories and audit history as the active snapshot and logs the import event."}
            </p>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-[#CBD5E1] dark:border-[#334155] bg-[#F9FAFB] dark:bg-[#1E293B]/60 hover:bg-[#F3F4F6] dark:hover:bg-[#1E293B] text-[13px] font-medium text-[#374151] dark:text-[#E2E8F0] transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Upload .json file</span>
            </button>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="import-json-textarea"
              className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]"
            >
              Or paste JSON directly
            </label>
            <textarea
              id="import-json-textarea"
              rows={9}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                if (importError) setImportError(null);
              }}
              placeholder='{"schema_version":"1.0","user_id":"student_001","memories":[],"audit_log":[]}'
              className="w-full p-3 text-[12px] font-mono bg-[#F9FAFB] dark:bg-[#0B1120] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] placeholder:text-[#9CA3AF] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
            />
          </div>

          {importError && (
            <div className="p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[12px] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/40 dark:text-[#FCA5A5]">
              {importError}
            </div>
          )}

          <button
            type="button"
            disabled={!pasteText.trim()}
            onClick={() => processImportText(pasteText)}
            className="w-full px-4 py-2.5 rounded-lg bg-[#111827] hover:bg-[#1F2937] dark:bg-[#F1F5F9] dark:text-[#0F172A] dark:hover:bg-white text-white text-[13px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Validate & import JSON
          </button>

          <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#1E293B] text-[12px] text-[#6B7280] dark:text-[#94A3B8] space-y-1">
            <div className="font-medium text-[#374151] dark:text-[#CBD5E1]">
              Schema contract
            </div>
            <p className="font-mono text-[11px] leading-relaxed">
              schema_version · user_id · source_model · exported_at · memories[]
              · audit_log[]
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
