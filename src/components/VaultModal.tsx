import { useEffect, useState } from "react";
import { Eye, EyeOff, Lock, Unlock, X } from "lucide-react";

export type VaultModalMode = "create" | "unlock";

interface VaultModalProps {
  open: boolean;
  mode: VaultModalMode;
  onClose: () => void;
  onCreateVault: (passphrase: string) => Promise<void>;
  onUnlockVault: (passphrase: string) => Promise<void>;
}

const MIN_PASSPHRASE_LENGTH = 8;

export function VaultModal({
  open,
  mode,
  onClose,
  onCreateVault,
  onUnlockVault,
}: VaultModalProps) {
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setPassphrase("");
      setConfirmPassphrase("");
      setShowPassphrase(false);
      setError(null);
      setSubmitting(false);
    }
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const isCreate = mode === "create";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isCreate) {
      if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
        setError(
          `Use at least ${MIN_PASSPHRASE_LENGTH} characters for your vault passphrase.`,
        );
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError("Passphrases do not match.");
        return;
      }
    } else if (!passphrase) {
      setError("Enter your passphrase to unlock the vault.");
      return;
    }

    setSubmitting(true);
    try {
      if (isCreate) {
        await onCreateVault(passphrase);
      } else {
        await onUnlockVault(passphrase);
      }
      setPassphrase("");
      setConfirmPassphrase("");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isCreate
            ? "Could not encrypt the vault in this browser."
            : "Incorrect passphrase. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E7EB] dark:border-[#1E293B] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {isCreate ? (
              <Lock className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            ) : (
              <Unlock className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            )}
            <h2
              id="vault-modal-title"
              className="text-[16px] font-semibold text-[#111827] dark:text-[#F1F5F9] truncate"
            >
              {isCreate ? "Lock Vault" : "Unlock Vault"}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-[13px] leading-relaxed text-[#525B6B] dark:text-[#94A3B8]">
            {isCreate
              ? "Encrypt your stored memories locally with PBKDF2 and AES-256-GCM before saving to this browser. Your raw passphrase is never stored or sent anywhere."
              : "Enter your passphrase to decrypt your stored memories into this session. You can also continue as a guest without unlocking."}
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="vault-passphrase-input"
              className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]"
            >
              Passphrase
            </label>
            <div className="relative">
              <input
                id="vault-passphrase-input"
                type={showPassphrase ? "text" : "password"}
                autoFocus
                autoComplete={isCreate ? "new-password" : "current-password"}
                value={passphrase}
                onChange={(e) => {
                  setPassphrase(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={
                  isCreate
                    ? "At least 8 characters"
                    : "Enter your vault passphrase"
                }
                disabled={submitting}
                className="w-full pr-10 px-3 py-2 text-[14px] bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] placeholder:text-[#9CA3AF] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase((prev) => !prev)}
                aria-label={
                  showPassphrase ? "Hide passphrase" : "Show passphrase"
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
              >
                {showPassphrase ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {isCreate && (
            <div className="space-y-1.5">
              <label
                htmlFor="vault-passphrase-confirm"
                className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]"
              >
                Confirm passphrase
              </label>
              <input
                id="vault-passphrase-confirm"
                type={showPassphrase ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassphrase}
                onChange={(e) => {
                  setConfirmPassphrase(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Re-enter your passphrase"
                disabled={submitting}
                className="w-full px-3 py-2 text-[14px] bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] placeholder:text-[#9CA3AF] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] disabled:opacity-60"
              />
            </div>
          )}

          {isCreate && (
            <p className="text-[12px] text-[#6B7280] dark:text-[#94A3B8] leading-relaxed">
              Because encryption happens strictly in your browser, a forgotten
              passphrase cannot be recovered. Keep a portable JSON backup if
              needed.
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[12px] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/40 dark:text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#D1D5DB] bg-white text-[13px] font-medium text-[#374151] hover:bg-[#F9FAFB] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155] transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {isCreate ? "Cancel" : "Continue as guest"}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-[13px] font-medium hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {submitting
                ? isCreate
                  ? "Encrypting..."
                  : "Unlocking..."
                : isCreate
                  ? "Encrypt & save"
                  : "Unlock vault"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
