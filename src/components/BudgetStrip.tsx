import { useState } from "react";
import { Check, Pencil } from "lucide-react";
import type { TutorMetrics } from "../types/memory.ts";
import {
  MAX_TOKEN_BUDGET_CHARS,
  MIN_TOKEN_BUDGET_CHARS,
} from "../types/memory.ts";

interface BudgetStripProps {
  tokenBudgetChars: number;
  onChangeBudget: (next: number) => void;
  metrics: TutorMetrics;
  userId: string;
  onChangeUserId: (next: string) => void;
  sourceModel: string;
  embedded?: boolean;
}

export function BudgetStrip({
  tokenBudgetChars,
  onChangeBudget,
  metrics,
  userId,
  onChangeUserId,
  sourceModel,
  embedded = false,
}: BudgetStripProps) {
  const [editingUser, setEditingUser] = useState(false);
  const [draftUser, setDraftUser] = useState(userId);

  const utilizationPct =
    tokenBudgetChars > 0
      ? Math.min(100, Math.round((metrics.packed_chars / tokenBudgetChars) * 100))
      : 0;
  const isTrimmed = metrics.raw_chars > metrics.packed_chars;

  const commitUser = () => {
    const trimmed = draftUser.trim().slice(0, 64);
    if (trimmed) {
      onChangeUserId(trimmed);
    } else {
      setDraftUser(userId);
    }
    setEditingUser(false);
  };

  const handleNumberChange = (val: string) => {
    const parsed = Number(val);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(
      MAX_TOKEN_BUDGET_CHARS,
      Math.max(MIN_TOKEN_BUDGET_CHARS, Math.round(parsed)),
    );
    onChangeBudget(clamped);
  };

  return (
    <section
      aria-label="Context budget and memory metrics"
      className={
        embedded
          ? "bg-white dark:bg-[#0F172A]"
          : "bg-white dark:bg-[#0F172A] border-b border-[#E5E7EB] dark:border-[#1E293B]"
      }
    >
      <div
        className={
          embedded
            ? "px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
            : "max-w-[1440px] mx-auto px-6 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
        }
      >
        {/* Interactive Token Budget Control */}
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          <div className="flex items-center gap-3 min-w-[260px] flex-1 sm:flex-initial">
            <label
              htmlFor="token-budget-slider"
              className="text-[13px] font-medium text-[#374151] dark:text-[#CBD5E1] whitespace-nowrap shrink-0"
            >
              Context budget
            </label>
            <input
              id="token-budget-slider"
              type="range"
              min={MIN_TOKEN_BUDGET_CHARS}
              max={MAX_TOKEN_BUDGET_CHARS}
              step={20}
              value={tokenBudgetChars}
              onChange={(e) => onChangeBudget(Number(e.target.value))}
              className="budget-slider w-32 sm:w-44 shrink-0"
            />
            <div className="flex items-center gap-1 shrink-0">
              <input
                type="number"
                aria-label="Token budget in characters"
                min={MIN_TOKEN_BUDGET_CHARS}
                max={MAX_TOKEN_BUDGET_CHARS}
                step={20}
                value={tokenBudgetChars}
                onChange={(e) => handleNumberChange(e.target.value)}
                className="w-[70px] px-2 py-1 text-[13px] font-mono tabular-nums text-right bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-[#334155] rounded-md text-[#111827] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
              />
              <span className="text-[12px] text-[#6B7280] dark:text-[#94A3B8] font-mono whitespace-nowrap">
                chars
              </span>
            </div>
          </div>

          {/* Fill indicator */}
          <div className="hidden sm:flex items-center gap-2.5 shrink-0">
            <svg
              width="96"
              height="6"
              viewBox="0 0 96 6"
              className="rounded-full overflow-hidden shrink-0"
              role="progressbar"
              aria-valuenow={metrics.packed_chars}
              aria-valuemin={0}
              aria-valuemax={tokenBudgetChars}
              aria-label="Packed budget utilization"
            >
              <rect
                x="0"
                y="0"
                width="96"
                height="6"
                rx="3"
                className="fill-[#E5E7EB] dark:fill-[#334155]"
              />
              <rect
                x="0"
                y="0"
                width={Math.round((96 * utilizationPct) / 100)}
                height="6"
                rx="3"
                fill={isTrimmed ? "#D97706" : "#2563EB"}
              />
            </svg>
            <span className="text-[12px] font-mono tabular-nums text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
              {utilizationPct}%{isTrimmed ? " · trimmed" : ""}
            </span>
          </div>
        </div>

        {/* Unboxed Tabular Metrics & Identity */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
          <div className="flex items-center gap-4 tabular-nums font-mono text-[12px]">
            <span className="text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
              Raw{" "}
              <strong className="font-semibold text-[#111827] dark:text-[#F1F5F9]">
                {metrics.raw_chars}
              </strong>
            </span>
            <span className="text-[#D1D5DB] dark:text-[#334155]" aria-hidden="true">
              |
            </span>
            <span className="text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
              Packed{" "}
              <strong className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                {metrics.packed_chars}
              </strong>
            </span>
            <span className="text-[#D1D5DB] dark:text-[#334155]" aria-hidden="true">
              |
            </span>
            <span className="text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
              Active{" "}
              <strong className="font-semibold text-[#15803D] dark:text-[#4ADE80]">
                {metrics.active_count}
              </strong>
            </span>
            <span className="text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
              Superseded{" "}
              <strong className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                {metrics.superseded_count}
              </strong>
            </span>
            <span className="text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
              Deleted{" "}
              <strong className="font-semibold text-[#B91C1C] dark:text-[#F87171]">
                {metrics.deleted_count}
              </strong>
            </span>
          </div>

          <span className="hidden xl:inline text-[#E5E7EB] dark:text-[#334155]" aria-hidden="true">
            |
          </span>

          <div className="flex items-center gap-2 text-[12px] text-[#525B6B] dark:text-[#94A3B8] shrink-0">
            {editingUser ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitUser();
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  value={draftUser}
                  onChange={(e) => setDraftUser(e.target.value)}
                  aria-label="Student user ID"
                  autoFocus
                  onBlur={commitUser}
                  className="px-1.5 py-0.5 text-[12px] font-mono bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#1D4ED8] dark:border-[#60A5FA] rounded text-[#111827] dark:text-[#F1F5F9] w-32 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Save user ID"
                  className="p-1 text-[#1D4ED8] dark:text-[#60A5FA] hover:bg-[#EFF6FF] dark:hover:bg-[#1E293B] rounded"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftUser(userId);
                  setEditingUser(true);
                }}
                className="inline-flex items-center gap-1 font-mono text-[#374151] dark:text-[#E2E8F0] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
                title="Edit student user_id"
              >
                <span>{userId}</span>
                <Pencil className="w-3 h-3 text-[#9CA3AF] dark:text-[#64748B]" />
              </button>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[#6B7280] dark:text-[#94A3B8] whitespace-nowrap">
              {sourceModel}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
