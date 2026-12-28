import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { AuditAction, AuditLogEntry } from "../types/memory.ts";

interface AuditLogViewProps {
  entries: AuditLogEntry[];
}

const ACTION_TABS: Array<{ id: "all" | AuditAction; label: string }> = [
  { id: "all", label: "All" },
  { id: "create", label: "Create" },
  { id: "update", label: "Update" },
  { id: "resolve_conflict", label: "Conflict" },
  { id: "delete", label: "Delete" },
  { id: "import", label: "Import" },
  { id: "export", label: "Export" },
];

const ACTION_COLOR: Record<AuditAction, string> = {
  create: "text-[#15803D] dark:text-[#4ADE80]",
  update: "text-[#1D4ED8] dark:text-[#60A5FA]",
  resolve_conflict: "text-[#B45309] dark:text-[#FBBF24]",
  delete: "text-[#B91C1C] dark:text-[#F87171]",
  import: "text-[#4338CA] dark:text-[#A5B4FC]",
  export: "text-[#4338CA] dark:text-[#A5B4FC]",
};

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 19).replace("T", " ");
}

export function AuditLogView({ entries }: AuditLogViewProps) {
  const [actionFilter, setActionFilter] = useState<"all" | AuditAction>("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Show newest first in the UI while underlying array stays strictly append-only
    return [...entries]
      .reverse()
      .filter((entry) => {
        if (actionFilter !== "all" && entry.action !== actionFilter) {
          return false;
        }
        if (q) {
          return (
            entry.summary.toLowerCase().includes(q) ||
            (entry.key ?? "").toLowerCase().includes(q) ||
            (entry.details ?? "").toLowerCase().includes(q) ||
            (entry.memory_id ?? "").toLowerCase().includes(q) ||
            entry.id.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [entries, actionFilter, query]);

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#111827] dark:text-[#F1F5F9]">
            Append-Only Audit Log
          </h1>
          <p className="mt-1 text-[14px] text-[#525B6B] dark:text-[#94A3B8]">
            Immutable history recording every create, update, resolve_conflict,
            delete, import, and export event.
          </p>
        </div>
        <div className="text-[13px] font-mono tabular-nums text-[#525B6B] dark:text-[#94A3B8]">
          {entries.length} total events
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E5E7EB]/60 dark:bg-[#1E293B] rounded-lg">
          {ACTION_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActionFilter(tab.id)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                actionFilter === tab.id
                  ? "bg-white text-[#111827] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]"
                  : "text-[#525B6B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#9CA3AF] dark:text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search audit events..."
            className="w-full pl-9 pr-3 py-1.5 text-[13px] bg-white dark:bg-[#0F172A] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] placeholder:text-[#9CA3AF] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#1E293B] bg-[#F9FAFB] dark:bg-[#111827] text-[12px] font-medium text-[#525B6B] dark:text-[#94A3B8]">
                <th className="py-2.5 pl-4 pr-3">Timestamp (UTC)</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Key / Memory</th>
                <th className="py-2.5 px-3 min-w-[280px]">Summary</th>
                <th className="py-2.5 pl-3 pr-4">Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1E293B] text-[13px]">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-12 px-4 text-center text-[#6B7280] dark:text-[#94A3B8]"
                  >
                    No audit entries match your current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E293B]/50 transition-colors align-top"
                  >
                    <td className="py-3 pl-4 pr-3 font-mono tabular-nums text-[12px] text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
                      {formatTimestamp(entry.timestamp)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`font-mono text-[12px] font-medium ${ACTION_COLOR[entry.action]}`}
                      >
                        {entry.action}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[12px] font-mono text-[#374151] dark:text-[#E2E8F0] whitespace-nowrap">
                      <div>{entry.key || "—"}</div>
                      {entry.memory_id && (
                        <div className="text-[11px] text-[#9CA3AF] dark:text-[#64748B]">
                          {entry.memory_id}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-[#1F2937] dark:text-[#E2E8F0] leading-snug">
                      <div>{entry.summary}</div>
                      {entry.details && (
                        <div className="mt-1 text-[12px] text-[#6B7280] dark:text-[#94A3B8]">
                          {entry.details}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-4 font-mono text-[12px] text-[#6B7280] dark:text-[#94A3B8] whitespace-nowrap">
                      {entry.source_model || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
