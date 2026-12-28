import { useEffect } from "react";
import { MessageSquare, Plus, Trash2, X } from "lucide-react";
import type { ChatSession } from "../types/memory.ts";

interface SessionHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onDeleteSession: (sessionId: string) => void;
}

function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const diffMin = Math.floor((Date.now() - ms) / 60_000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ms).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}

export function SessionHistoryDrawer({
  open,
  onClose,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
}: SessionHistoryDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#111827]/40 dark:bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-history-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm h-full bg-white dark:bg-[#0F172A] border-l border-[#E5E7EB] dark:border-[#1E293B] shadow-xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="session-history-title"
              className="text-[16px] font-semibold text-[#111827] dark:text-[#F1F5F9]"
            >
              Past Sessions
            </h2>
            <p className="text-[12px] text-[#525B6B] dark:text-[#94A3B8]">
              {sessions.length}{" "}
              {sessions.length === 1 ? "saved conversation" : "saved conversations"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session history"
            className="p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New Chat Action */}
        <div className="p-4 border-b border-[#F3F4F6] dark:border-[#1E293B]">
          <button
            type="button"
            onClick={() => {
              onNewSession();
              onClose();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13px] font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New chat session</span>
          </button>
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {sessions.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
              <MessageSquare className="w-7 h-7 text-[#9CA3AF] dark:text-[#475569] mb-2" />
              <p className="text-[14px] font-medium text-[#111827] dark:text-[#E2E8F0]">
                No saved sessions yet
              </p>
              <p className="mt-1 text-[12.5px] text-[#6B7280] dark:text-[#94A3B8]">
                Start chatting in the Tutor tab and your sessions will appear
                here automatically.
              </p>
            </div>
          ) : (
            sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const messageCount = session.turns.filter(
                (t) => t.role === "user",
              ).length;
              return (
                <div
                  key={session.id}
                  className={`group flex items-center gap-2 rounded-lg px-3 py-2.5 transition-colors ${
                    isActive
                      ? "bg-[#EFF6FF] dark:bg-[#1E293B]"
                      : "hover:bg-[#F3F4F6] dark:hover:bg-[#1E293B]/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(session.id);
                      onClose();
                    }}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div
                      className={`text-[13px] font-medium truncate ${
                        isActive
                          ? "text-[#1D4ED8] dark:text-[#60A5FA]"
                          : "text-[#111827] dark:text-[#E2E8F0]"
                      }`}
                    >
                      {session.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[#6B7280] dark:text-[#94A3B8] font-mono tabular-nums">
                      <span>{formatRelativeTime(session.updated_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {messageCount} {messageCount === 1 ? "prompt" : "prompts"}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    aria-label={`Delete session ${session.title}`}
                    className="p-1.5 rounded-md text-[#9CA3AF] hover:text-[#B91C1C] hover:bg-[#FEF2F2] dark:text-[#64748B] dark:hover:text-[#F87171] dark:hover:bg-[#450A0A]/40 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
