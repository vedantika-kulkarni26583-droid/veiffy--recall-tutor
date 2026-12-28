import { Fragment, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import type {
  MemoryItem,
  MemoryScope,
  MemoryStatus,
} from "../types/memory.ts";
import { MEMORY_SCOPES } from "../types/memory.ts";

interface MemoriesLedgerProps {
  memories: MemoryItem[];
  onAddMemory: (input: {
    key: string;
    scope: MemoryScope;
    content: string;
    confidence: number;
  }) => void;
  onUpdateMemory: (
    id: string,
    updates: { content?: string; scope?: MemoryScope; confidence?: number },
  ) => void;
  onDeleteMemory: (id: string) => void;
  onRestoreMemory: (id: string) => void;
}

const STATUS_TABS: Array<{ id: "all" | MemoryStatus; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "superseded", label: "Superseded" },
  { id: "deleted", label: "Deleted" },
];

const STATUS_COLOR: Record<MemoryStatus, string> = {
  active: "text-[#15803D] dark:text-[#4ADE80]",
  superseded: "text-[#B45309] dark:text-[#FBBF24]",
  deleted: "text-[#B91C1C] dark:text-[#F87171]",
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 16).replace("T", " ");
}

export function MemoriesLedger({
  memories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onRestoreMemory,
}: MemoriesLedgerProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | MemoryStatus>("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | MemoryScope>("all");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add form state
  const [newScope, setNewScope] = useState<MemoryScope>("preference");
  const [newKey, setNewKey] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newConfidence, setNewConfidence] = useState("0.90");

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editConfidence, setEditConfidence] = useState("0.90");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...memories]
      .filter((m) => {
        if (statusFilter !== "all" && m.status !== statusFilter) return false;
        if (scopeFilter !== "all" && m.scope !== scopeFilter) return false;
        if (q) {
          return (
            m.key.toLowerCase().includes(q) ||
            m.content.toLowerCase().includes(q) ||
            m.scope.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [memories, statusFilter, scopeFilter, query]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const content = newContent.trim();
    if (!content) return;
    onAddMemory({
      scope: newScope,
      key: newKey.trim() || `${newScope}.item`,
      content,
      confidence: Number(newConfidence) || 0.9,
    });
    setNewKey("");
    setNewContent("");
    setNewConfidence("0.90");
    setShowAddForm(false);
  };

  const startEdit = (m: MemoryItem) => {
    setEditingId(m.id);
    setEditContent(m.content);
    setEditConfidence(m.confidence.toFixed(2));
    setExpandedId(m.id);
  };

  const saveEdit = (id: string) => {
    if (editContent.trim()) {
      onUpdateMemory(id, {
        content: editContent.trim(),
        confidence: Number(editConfidence),
      });
    }
    setEditingId(null);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#111827] dark:text-[#F1F5F9]">
            Durable Memories
          </h1>
          <p className="mt-1 text-[14px] text-[#525B6B] dark:text-[#94A3B8]">
            Complete student memory ledger preserving active, superseded, and
            soft-deleted records for auditability.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{showAddForm ? "Close form" : "Add memory"}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-white dark:bg-[#0F172A] border border-[#E5E7EB] dark:border-[#1E293B] rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
              Scope
            </label>
            <select
              value={newScope}
              onChange={(e) => setNewScope(e.target.value as MemoryScope)}
              className="w-full px-3 py-2 text-[13px] bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
            >
              {MEMORY_SCOPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
              Key / topic
            </label>
            <input
              type="text"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="e.g. preference.examples"
              className="w-full px-3 py-2 text-[13px] font-mono bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] placeholder:text-[#9CA3AF] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
              Durable memory statement
            </label>
            <input
              type="text"
              required
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Prefers visual intuition before symbolic equations."
              className="w-full px-3 py-2 text-[13px] bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] placeholder:text-[#9CA3AF] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
            />
          </div>
          <div className="md:col-span-1">
            <label className="block text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
              Conf.
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={newConfidence}
              onChange={(e) => setNewConfidence(e.target.value)}
              className="w-full px-2.5 py-2 text-[13px] font-mono tabular-nums bg-[#F9FAFB] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#111827] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
            />
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#1F2937] dark:bg-[#F1F5F9] dark:text-[#0F172A] dark:hover:bg-white text-white text-[13px] font-medium transition-colors whitespace-nowrap"
            >
              Save entry
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#E5E7EB]/60 dark:bg-[#1E293B] rounded-lg">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? "bg-white text-[#111827] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]"
                    : "text-[#525B6B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by memory scope"
            value={scopeFilter}
            onChange={(e) =>
              setScopeFilter(e.target.value as "all" | MemoryScope)
            }
            className="px-3 py-1.5 text-[12px] font-medium bg-white dark:bg-[#0F172A] border border-[#D1D5DB] dark:border-[#334155] rounded-lg text-[#374151] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
          >
            <option value="all">All scopes</option>
            {MEMORY_SCOPES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#9CA3AF] dark:text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search key, content, or ID..."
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
                <th className="py-2.5 pl-4 pr-2 w-8" aria-label="Expand" />
                <th className="py-2.5 px-3">Scope</th>
                <th className="py-2.5 px-3">Key</th>
                <th className="py-2.5 px-3 min-w-[260px]">Content</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Conf.</th>
                <th className="py-2.5 px-3">Updated (UTC)</th>
                <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1E293B] text-[13px]">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 px-4 text-center text-[#6B7280] dark:text-[#94A3B8]"
                  >
                    No memories match your current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((m) => {
                  const isExpanded = expandedId === m.id;
                  const isEditing = editingId === m.id;
                  return (
                    <Fragment key={m.id}>
                      <tr className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E293B]/50 transition-colors">
                        <td className="py-2.5 pl-4 pr-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(isExpanded ? null : m.id)
                            }
                            aria-label={`Toggle details for ${m.key}`}
                            className="p-0.5 text-[#6B7280] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 capitalize text-[#374151] dark:text-[#CBD5E1] whitespace-nowrap">
                          {m.scope}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[12px] text-[#111827] dark:text-[#F1F5F9] whitespace-nowrap">
                          {m.key}
                        </td>
                        <td className="py-2.5 px-3 text-[#1F2937] dark:text-[#E2E8F0] leading-snug">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editContent}
                              onChange={(e) => setEditContent(e.target.value)}
                              className="w-full px-2 py-1 text-[13px] bg-white dark:bg-[#1E293B] border border-[#1D4ED8] dark:border-[#60A5FA] rounded text-[#111827] dark:text-[#F1F5F9] focus:outline-none"
                            />
                          ) : (
                            <span
                              className={
                                m.status !== "active"
                                  ? "line-through text-[#6B7280] dark:text-[#64748B]"
                                  : ""
                              }
                            >
                              {m.content}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-[12px] font-medium capitalize ${STATUS_COLOR[m.status]}`}
                          >
                            {m.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[12px] text-[#374151] dark:text-[#E2E8F0] whitespace-nowrap">
                          {isEditing ? (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="1"
                              value={editConfidence}
                              onChange={(e) => setEditConfidence(e.target.value)}
                              className="w-16 px-1.5 py-0.5 text-right bg-white dark:bg-[#1E293B] border border-[#1D4ED8] dark:border-[#60A5FA] rounded text-[#111827] dark:text-[#F1F5F9] focus:outline-none"
                            />
                          ) : (
                            m.confidence.toFixed(2)
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[12px] text-[#525B6B] dark:text-[#94A3B8] whitespace-nowrap">
                          {formatDate(m.updated_at)}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => saveEdit(m.id)}
                                className="text-[12px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="text-[12px] text-[#6B7280] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : m.status === "active" ? (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => startEdit(m)}
                                className="text-[12px] font-medium text-[#374151] hover:text-[#1D4ED8] dark:text-[#CBD5E1] dark:hover:text-[#60A5FA]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteMemory(m.id)}
                                title="Soft-delete (forget) this memory"
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#B91C1C] hover:text-[#991B1B] dark:text-[#F87171] dark:hover:text-[#FCA5A5]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Forget</span>
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onRestoreMemory(m.id)}
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#374151] hover:text-[#1D4ED8] dark:text-[#CBD5E1] dark:hover:text-[#60A5FA]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restore</span>
                            </button>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[#F9FAFB] dark:bg-[#111827]">
                          <td colSpan={8} className="px-10 py-3 text-[12px] text-[#4B5563] dark:text-[#94A3B8]">
                            <div className="flex flex-wrap gap-x-6 gap-y-1">
                              <span>
                                <strong className="text-[#374151] dark:text-[#E2E8F0]">ID:</strong>{" "}
                                <span className="font-mono">{m.id}</span>
                              </span>
                              <span>
                                <strong className="text-[#374151] dark:text-[#E2E8F0]">
                                  Updated ISO:
                                </strong>{" "}
                                <span className="font-mono">{m.updated_at}</span>
                              </span>
                              {m.superseded_by && (
                                <span>
                                  <strong className="text-[#B45309] dark:text-[#FBBF24]">
                                    Superseded by:
                                  </strong>{" "}
                                  <span className="font-mono">
                                    {m.superseded_by}
                                  </span>
                                </span>
                              )}
                            </div>
                            {m.source_message && (
                              <p className="mt-1.5 text-[#525B6B] dark:text-[#94A3B8]">
                                <strong className="text-[#374151] dark:text-[#E2E8F0]">
                                  Source message:
                                </strong>{" "}
                                &ldquo;{m.source_message}&rdquo;
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
