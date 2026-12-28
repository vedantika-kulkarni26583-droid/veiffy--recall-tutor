import { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, Copy, RotateCcw } from "lucide-react";
import type {
  ChatTurn,
  PackedMemoryReport,
  TutorResponsePayload,
} from "../types/memory.ts";

interface TutorWorkspaceProps {
  turns: ChatTurn[];
  isSending: boolean;
  onSendMessage: (message: string) => void;
  onClearChat: () => void;
  packedReport: PackedMemoryReport;
  latestPayload: TutorResponsePayload | null;
}

const SCENARIO_PROMPTS = [
  {
    label: "Test conflict",
    prompt:
      "Actually, stop giving short examples first—I want formal step-by-step derivations before any practice problems.",
  },
  {
    label: "Test forget",
    prompt: "Please forget the Python snippets goal from my memory.",
  },
  {
    label: "Test chit-chat",
    prompt: "Hey, thanks! Grabbing coffee and ready to study in a minute.",
  },
  {
    label: "Test tutoring",
    prompt:
      "Explain how to differentiate cos(4x) using the chain rule and check my understanding.",
  },
];

const SCOPE_TEXT_COLOR: Record<string, string> = {
  language: "text-[#1D4ED8] dark:text-[#60A5FA]",
  mistake: "text-[#B91C1C] dark:text-[#F87171]",
  goal: "text-[#0F766E] dark:text-[#2DD4BF]",
  preference: "text-[#6D28D9] dark:text-[#C4B5FD]",
};

const ACTION_LABEL: Record<string, string> = {
  create: "Created",
  update: "Updated",
  resolve_conflict: "Resolved conflict",
  delete: "Deleted",
  import: "Imported",
  export: "Exported",
};

const ACTION_TEXT_COLOR: Record<string, string> = {
  create: "text-[#15803D] dark:text-[#4ADE80]",
  update: "text-[#1D4ED8] dark:text-[#60A5FA]",
  resolve_conflict: "text-[#B45309] dark:text-[#FBBF24]",
  delete: "text-[#B91C1C] dark:text-[#F87171]",
  import: "text-[#4338CA] dark:text-[#A5B4FC]",
  export: "text-[#4338CA] dark:text-[#A5B4FC]",
};

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function TutorWorkspace({
  turns,
  isSending,
  onSendMessage,
  onClearChat,
  packedReport,
  latestPayload,
}: TutorWorkspaceProps) {
  const [input, setInput] = useState("");
  const [inspectorTab, setInspectorTab] = useState<"packed" | "json">("packed");
  const [copiedJson, setCopiedJson] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length, isSending]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput("");
    onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const copyPayloadJson = async () => {
    if (!latestPayload) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(latestPayload, null, 2),
      );
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const includedEntries = packedReport.entries.filter((e) => e.included);
  const deferredEntries = packedReport.entries.filter((e) => !e.included);

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left Zone: Tutor Conversation */}
      <section
        aria-label="Tutor conversation"
        className="lg:col-span-7 flex flex-col bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl min-h-[600px] lg:h-[calc(100vh-108px)]"
      >
        {/* Conversation Header */}
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] dark:border-[#1E293B] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
              Tutor Session
            </h1>
            <p className="text-[12px] text-[#525B6B] dark:text-[#94A3B8] truncate">
              Uses {includedEntries.length} of {packedReport.entries.length}{" "}
              active memories
            </p>
          </div>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium text-[#525B6B] hover:text-[#111827] hover:bg-[#F3F4F6] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] dark:hover:bg-[#1E293B] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New chat</span>
            </button>
          )}
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {turns.length === 0 ? (
            <div className="h-full flex flex-col justify-center max-w-lg mx-auto py-8">
              <h2 className="text-[20px] font-semibold text-[#111827] dark:text-[#F1F5F9] tracking-tight text-balance">
                Persistent tutoring that remembers what lasts
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[#525B6B] dark:text-[#94A3B8]">
                Every message runs through the memory manager: durable
                preferences, goals, mistakes, and languages are stored,
                contradictions supersede older entries, explicit forget requests
                are soft-deleted, and transient chit-chat is ignored.
              </p>

              <div className="mt-6 space-y-2">
                <p className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
                  Try a quick scenario
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SCENARIO_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isSending}
                      onClick={() => onSendMessage(item.prompt)}
                      className="text-left p-3 rounded-lg border border-[#E5E7EB] dark:border-[#1E293B] bg-[#F9FAFB] dark:bg-[#111827] hover:bg-[#F3F4F6] dark:hover:bg-[#1E293B] hover:border-[#D1D5DB] dark:hover:border-[#334155] transition-colors disabled:opacity-50"
                    >
                      <span className="block text-[12px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                        {item.label}
                      </span>
                      <span className="mt-1 block text-[12px] leading-snug text-[#4B5563] dark:text-[#94A3B8] line-clamp-2">
                        {item.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <div
                key={turn.id}
                className={
                  turn.role === "user"
                    ? "flex flex-col items-end"
                    : "flex flex-col items-start"
                }
              >
                <div className="flex items-center gap-2 mb-1 text-[12px] text-[#6B7280] dark:text-[#94A3B8]">
                  <span className="font-medium text-[#374151] dark:text-[#CBD5E1]">
                    {turn.role === "user" ? "Student" : "Veiffy"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatTime(turn.timestamp)}
                  </span>
                </div>

                {turn.role === "user" ? (
                  <div className="max-w-[85%] px-4 py-2.5 rounded-xl bg-[#111827] dark:bg-[#2563EB] text-white text-[14px] leading-relaxed whitespace-pre-wrap">
                    {turn.content}
                  </div>
                ) : turn.error ? (
                  <div className="max-w-[92%] px-4 py-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[13px] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/40 dark:text-[#FCA5A5] leading-relaxed">
                    <span className="font-semibold">Error: </span>
                    {turn.error}
                  </div>
                ) : (
                  <div className="max-w-[92%] space-y-2.5">
                    <div className="px-4 py-3 rounded-xl border border-[#E5E7EB] dark:border-[#1E293B] bg-[#F9FAFB] dark:bg-[#1E293B]/60 text-[14px] leading-relaxed text-[#1F2937] dark:text-[#F1F5F9] whitespace-pre-wrap">
                      {turn.content}
                    </div>

                    {/* Quiet unboxed memory diff summary */}
                    <div className="px-1 text-[12px] text-[#525B6B] dark:text-[#94A3B8] space-y-1">
                      {turn.applied_actions && turn.applied_actions.length > 0 ? (
                        turn.applied_actions.map((act, idx) => (
                          <div
                            key={`${turn.id}-act-${idx}`}
                            className="flex flex-wrap items-baseline gap-x-2"
                          >
                            <span
                              className={`font-semibold ${
                                ACTION_TEXT_COLOR[act.action] ||
                                "text-[#374151] dark:text-[#CBD5E1]"
                              }`}
                            >
                              {ACTION_LABEL[act.action] || act.action}
                            </span>
                            {act.key && (
                              <span className="font-mono text-[#374151] dark:text-[#E2E8F0]">
                                {act.key}
                              </span>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{act.summary}</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-[#6B7280] dark:text-[#94A3B8]">
                          No durable memory changes recorded (chit-chat or already stored).
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}

          {isSending && (
            <div className="flex flex-col items-start">
              <div className="text-[12px] text-[#6B7280] dark:text-[#94A3B8] mb-1">
                Veiffy · Updating memory
              </div>
              <div className="px-4 py-3 rounded-xl border border-[#E5E7EB] dark:border-[#1E293B] bg-[#F9FAFB] dark:bg-[#1E293B]/60 w-72 space-y-2">
                <div className="h-3 bg-[#E5E7EB] dark:bg-[#334155] rounded w-11/12 animate-pulse" />
                <div className="h-3 bg-[#E5E7EB] dark:bg-[#334155] rounded w-3/4 animate-pulse" />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Scenario shortcut strip when conversation has started */}
        {turns.length > 0 && (
          <div className="px-5 pt-2.5 flex items-center gap-2 overflow-x-auto border-t border-[#F3F4F6] dark:border-[#1E293B]">
            {SCENARIO_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={isSending}
                onClick={() => onSendMessage(item.prompt)}
                className="px-2.5 py-1 text-[12px] font-medium text-[#4B5563] bg-[#F3F4F6] hover:bg-[#E5E7EB] hover:text-[#111827] dark:text-[#CBD5E1] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* Message Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-4 pt-3.5 pb-3.5 rounded-b-xl bg-gradient-to-b from-[#F8FAFF] to-[#EEF2FF]/75 dark:from-[#0F172A] dark:to-[#1E293B]/70 border-t border-[#C7D2FE]/80 dark:border-[#334155]"
        >
          <div className="flex items-end gap-2.5">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={2}
              placeholder="What would you like to learn today? Ask a question or share how you learn best..."
              disabled={isSending}
              className="flex-1 resize-none px-4 py-3 text-[14.5px] leading-relaxed text-[#111827] dark:text-[#F1F5F9] placeholder:text-[#5B6472] dark:placeholder:text-[#94A3B8] bg-white dark:bg-[#0B1120] border border-[#93C5FD] dark:border-[#3B82F6]/60 rounded-xl shadow-sm hover:border-[#3B82F6] dark:hover:border-[#60A5FA] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/15 focus:border-[#2563EB] dark:focus:border-[#60A5FA] transition-colors disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="inline-flex items-center justify-center gap-1.5 h-[42px] px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <span>Send</span>
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
          <p className="mt-2 px-1 text-[11.5px] text-[#525B6B] dark:text-[#94A3B8]">
            Press Enter to send · Shift + Enter for a new line
          </p>
        </form>
      </section>

      {/* Right Zone: Packed Context & Exact Turn JSON Inspector */}
      <aside
        aria-label="Context packer and response JSON inspector"
        className="lg:col-span-5 flex flex-col bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl min-h-[520px] lg:h-[calc(100vh-108px)]"
      >
        <div className="px-4 py-3 border-b border-[#E5E7EB] dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Inspector view"
            className="flex items-center gap-1 p-1 bg-[#F3F4F6] dark:bg-[#1E293B] rounded-lg"
          >
            <button
              role="tab"
              type="button"
              aria-selected={inspectorTab === "packed"}
              onClick={() => setInspectorTab("packed")}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inspectorTab === "packed"
                  ? "bg-white text-[#111827] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]"
                  : "text-[#525B6B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
              }`}
            >
              Packed Context
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={inspectorTab === "json"}
              onClick={() => setInspectorTab("json")}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inspectorTab === "json"
                  ? "bg-white text-[#111827] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]"
                  : "text-[#525B6B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
              }`}
            >
              Turn JSON
            </button>
          </div>

          {inspectorTab === "json" && latestPayload && (
            <button
              type="button"
              onClick={copyPayloadJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6] dark:text-[#E2E8F0] dark:hover:bg-[#1E293B] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {copiedJson ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy JSON</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {inspectorTab === "packed" ? (
            <div className="space-y-6">
              <div>
                <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#E5E7EB] dark:border-[#1E293B]">
                  <h2 className="text-[13px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    Included in prompt ({includedEntries.length})
                  </h2>
                </div>

                {includedEntries.length === 0 ? (
                  <p className="py-4 text-[13px] text-[#6B7280] dark:text-[#94A3B8]">
                    No active memories are currently included. Add a memory or
                    adjust context limits in Portability &rarr; Debug / Context
                    Info.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F3F4F6] dark:divide-[#1E293B]">
                    {includedEntries.map((entry) => (
                      <li key={entry.item.id} className="py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-semibold capitalize ${
                                SCOPE_TEXT_COLOR[entry.item.scope] ||
                                "text-[#374151] dark:text-[#CBD5E1]"
                              }`}
                            >
                              {entry.item.scope}
                            </span>
                            <span aria-hidden="true" className="text-[#9CA3AF] dark:text-[#475569]">
                              ·
                            </span>
                            <span className="font-mono text-[#374151] dark:text-[#E2E8F0] truncate">
                              {entry.item.key}
                            </span>
                          </div>
                        </div>
                        <p className="text-[13px] leading-snug text-[#1F2937] dark:text-[#E2E8F0]">
                          {entry.item.content}
                        </p>
                        <div className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#94A3B8]">
                          confidence {entry.item.confidence.toFixed(2)} ·
                          priority {entry.priority_score.toFixed(2)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#E5E7EB] dark:border-[#1E293B]">
                  <h2 className="text-[13px] font-semibold text-[#111827] dark:text-[#F1F5F9]">
                    Deferred ({deferredEntries.length})
                  </h2>
                </div>

                {deferredEntries.length === 0 ? (
                  <p className="py-4 text-[13px] text-[#6B7280] dark:text-[#94A3B8]">
                    All active memories are currently included. Adjust context
                    limits in Portability &rarr; Debug / Context Info.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F3F4F6] dark:divide-[#1E293B]">
                    {deferredEntries.map((entry) => (
                      <li key={entry.item.id} className="py-3 opacity-75 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold capitalize text-[#525B6B] dark:text-[#94A3B8]">
                              {entry.item.scope}
                            </span>
                            <span aria-hidden="true" className="text-[#9CA3AF] dark:text-[#475569]">
                              ·
                            </span>
                            <span className="font-mono text-[#525B6B] dark:text-[#94A3B8] truncate">
                              {entry.item.key}
                            </span>
                          </div>
                        </div>
                        <p className="text-[13px] leading-snug text-[#4B5563] dark:text-[#CBD5E1]">
                          {entry.item.content}
                        </p>
                        <div className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#94A3B8]">
                          confidence {entry.item.confidence.toFixed(2)} ·
                          priority {entry.priority_score.toFixed(2)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-2 border-t border-[#E5E7EB] dark:border-[#1E293B] text-[12px] text-[#6B7280] dark:text-[#94A3B8] leading-relaxed">
                Ranking weighs scope priority (language, mistake, goal,
                preference), confidence score, and recency. Superseded and
                deleted records are never packed into tutor prompts.
              </div>
            </div>
          ) : latestPayload ? (
            <div className="space-y-3">
              <div className="text-[12px] text-[#525B6B] dark:text-[#94A3B8]">
                Exact structured JSON contract returned from the latest turn
                (keys:{" "}
                <span className="font-mono text-[#111827] dark:text-[#F1F5F9]">
                  tutor_reply
                </span>
                ,{" "}
                <span className="font-mono text-[#111827] dark:text-[#F1F5F9]">
                  state
                </span>
                ,{" "}
                <span className="font-mono text-[#111827] dark:text-[#F1F5F9]">
                  metrics
                </span>
                ).
              </div>
              <pre className="p-3.5 rounded-lg bg-[#F9FAFB] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#1E293B] text-[12px] font-mono leading-relaxed text-[#1F2937] dark:text-[#CBD5E1] overflow-x-auto whitespace-pre-wrap break-words">
                {JSON.stringify(latestPayload, null, 2)}
              </pre>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
              <p className="text-[14px] font-medium text-[#111827] dark:text-[#F1F5F9]">
                No tutor turn yet
              </p>
              <p className="mt-1.5 text-[13px] text-[#6B7280] dark:text-[#94A3B8] max-w-xs">
                Send a message in the Tutor Session to inspect the exact JSON
                response with updated state and metrics.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
