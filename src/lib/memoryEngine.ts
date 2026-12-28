import type {
  AuditAction,
  AuditLogEntry,
  MemoryItem,
  MemoryOperation,
  MemoryScope,
  MemoryStatus,
  PackedMemoryEntry,
  PackedMemoryReport,
  TutorMetrics,
  TutorState,
} from "../types/memory.ts";
import {
  AUDIT_ACTIONS,
  DEFAULT_SOURCE_MODEL,
  MEMORY_SCOPES,
  MEMORY_STATUSES,
  SCHEMA_VERSION,
} from "../types/memory.ts";

const SCOPE_PRIORITY_WEIGHT: Record<MemoryScope, number> = {
  language: 1.0,
  mistake: 0.9,
  goal: 0.8,
  preference: 0.72,
};

export function createId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36).slice(-5);
  return `${prefix}_${timePart}${randomPart}`;
}

export function clampConfidence(value: unknown, fallback = 0.8): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.round(Math.min(1, Math.max(0, num)) * 100) / 100;
}

export function normalizeKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return cleaned || "general.note";
}

export function isValidScope(value: unknown): value is MemoryScope {
  return (
    typeof value === "string" &&
    (MEMORY_SCOPES as readonly string[]).includes(value)
  );
}

export function isValidStatus(value: unknown): value is MemoryStatus {
  return (
    typeof value === "string" &&
    (MEMORY_STATUSES as readonly string[]).includes(value)
  );
}

export function isValidAuditAction(value: unknown): value is AuditAction {
  return (
    typeof value === "string" &&
    (AUDIT_ACTIONS as readonly string[]).includes(value)
  );
}

export function serializeMemoryForPrompt(item: MemoryItem): string {
  return `- [${item.scope} | key=${item.key} | conf=${item.confidence.toFixed(2)}] ${item.content}`;
}

function computePriorityScore(item: MemoryItem, nowMs: number): number {
  const scopeWeight = SCOPE_PRIORITY_WEIGHT[item.scope] ?? 0.7;
  const confWeight = clampConfidence(item.confidence, 0.7);
  const parsedTime = Date.parse(item.updated_at);
  const ageDays = Number.isFinite(parsedTime)
    ? Math.max(0, (nowMs - parsedTime) / (1000 * 60 * 60 * 24))
    : 30;
  // Gentle recency decay so newer durable memories break ties over older ones
  const recencyBonus = Math.max(0, 1 - ageDays / 90);
  const raw = scopeWeight * 0.45 + confWeight * 0.4 + recencyBonus * 0.15;
  return Math.round(raw * 1000) / 1000;
}

/**
 * Deterministically ranks active memories and packs the highest-priority subset
 * strictly within `budgetChars`. Computes exact raw and packed character counts.
 */
export function packMemories(
  memories: MemoryItem[],
  budgetChars: number,
  nowMs = Date.now(),
): PackedMemoryReport {
  const safeBudget = Math.max(0, Math.floor(budgetChars));
  const activeItems = memories.filter((m) => m.status === "active");

  const scored: PackedMemoryEntry[] = activeItems
    .map((item) => {
      const serialized = serializeMemoryForPrompt(item);
      const priority_score = computePriorityScore(item, nowMs);
      return {
        item,
        serialized,
        // +1 accounts for newline separator when joined into context block
        char_cost: serialized.length,
        priority_score,
        included: false,
        reason: "",
      };
    })
    .sort((a, b) => {
      if (b.priority_score !== a.priority_score) {
        return b.priority_score - a.priority_score;
      }
      return b.item.updated_at.localeCompare(a.item.updated_at);
    });

  // Raw serialized character count of all active memories joined by newlines
  const raw_chars =
    scored.length === 0
      ? 0
      : scored.map((e) => e.serialized).join("\n").length;

  let packed_chars = 0;
  const packed_items: MemoryItem[] = [];
  const deferred_items: MemoryItem[] = [];

  for (const entry of scored) {
    const separatorCost = packed_items.length > 0 ? 1 : 0;
    const nextLength = packed_chars + separatorCost + entry.char_cost;
    if (nextLength <= safeBudget) {
      entry.included = true;
      entry.reason = `Packed (priority ${entry.priority_score.toFixed(2)})`;
      packed_chars = nextLength;
      packed_items.push(entry.item);
    } else {
      entry.included = false;
      entry.reason = `Deferred (exceeds ${safeBudget}-char budget by ${nextLength - safeBudget})`;
      deferred_items.push(entry.item);
    }
  }

  return {
    budget_chars: safeBudget,
    raw_chars,
    packed_chars,
    packed_items,
    deferred_items,
    entries: scored,
  };
}

export function computeMetrics(
  state: TutorState,
  budgetChars: number,
): TutorMetrics {
  const report = packMemories(state.memories, budgetChars);
  let active_count = 0;
  let superseded_count = 0;
  let deleted_count = 0;

  for (const m of state.memories) {
    if (m.status === "active") active_count += 1;
    else if (m.status === "superseded") superseded_count += 1;
    else if (m.status === "deleted") deleted_count += 1;
  }

  return {
    raw_chars: report.raw_chars,
    packed_chars: report.packed_chars,
    active_count,
    superseded_count,
    deleted_count,
  };
}

function findMatchingActiveMemory(
  memories: MemoryItem[],
  op: MemoryOperation,
): MemoryItem | undefined {
  if (op.target_id) {
    const byId = memories.find(
      (m) => m.id === op.target_id && m.status === "active",
    );
    if (byId) return byId;
  }
  if (op.key) {
    const norm = normalizeKey(op.key);
    return memories.find(
      (m) => normalizeKey(m.key) === norm && m.status === "active",
    );
  }
  return undefined;
}

/**
 * Applies structured LLM memory operations deterministically so the audit_log
 * stays strictly append-only, soft-deletes and conflict supersession are exact,
 * and timestamps/confidence values are always valid.
 */
export function applyMemoryOperations(
  currentState: TutorState,
  operations: MemoryOperation[],
  sourceMessage: string,
  sourceModel = DEFAULT_SOURCE_MODEL,
  nowIso = new Date().toISOString(),
): {
  nextState: TutorState;
  appliedEntries: AuditLogEntry[];
} {
  const nextMemories: MemoryItem[] = currentState.memories.map((m) => ({ ...m }));
  const nextAudit: AuditLogEntry[] = [...currentState.audit_log];
  const appliedEntries: AuditLogEntry[] = [];
  const truncatedMessage = sourceMessage.trim().slice(0, 240);

  const pushAudit = (entry: Omit<AuditLogEntry, "id" | "timestamp" | "source_model">) => {
    const full: AuditLogEntry = {
      id: createId("aud"),
      timestamp: nowIso,
      source_model: sourceModel,
      ...entry,
    };
    nextAudit.push(full);
    appliedEntries.push(full);
  };

  for (const op of operations) {
    if (!op || typeof op !== "object") continue;

    if (op.action === "delete") {
      const target = findMatchingActiveMemory(nextMemories, op);
      if (!target) continue;
      target.status = "deleted";
      target.updated_at = nowIso;
      pushAudit({
        action: "delete",
        memory_id: target.id,
        key: target.key,
        summary: `Deleted memory "${target.key}" on user request.`,
        details: op.reason || truncatedMessage,
      });
      continue;
    }

    if (op.action === "resolve_conflict") {
      const content = (op.content ?? "").trim();
      if (!content) continue;
      const scope: MemoryScope = isValidScope(op.scope) ? op.scope : "preference";
      const existing = findMatchingActiveMemory(nextMemories, op);
      const nextKey = existing ? existing.key : normalizeKey(op.key || `${scope}.item`);
      const newId = createId("mem");
      const newItem: MemoryItem = {
        id: newId,
        key: nextKey,
        scope: existing ? existing.scope : scope,
        content,
        status: "active",
        confidence: clampConfidence(op.confidence, 0.9),
        updated_at: nowIso,
        source_message: truncatedMessage,
      };

      if (existing) {
        existing.status = "superseded";
        existing.superseded_by = newId;
        existing.updated_at = nowIso;
        nextMemories.push(newItem);
        pushAudit({
          action: "resolve_conflict",
          memory_id: newId,
          key: nextKey,
          summary: `Superseded "${existing.content}" with "${content}".`,
          details: `old_id=${existing.id} · ${op.reason || "Contradicts prior active memory"}`,
        });
      } else {
        // Fallback to create if no matching active memory existed
        nextMemories.push(newItem);
        pushAudit({
          action: "create",
          memory_id: newId,
          key: nextKey,
          summary: `Created ${newItem.scope} memory "${nextKey}".`,
          details: op.reason || content,
        });
      }
      continue;
    }

    if (op.action === "update") {
      const target = findMatchingActiveMemory(nextMemories, op);
      const content = (op.content ?? "").trim();
      if (!target) {
        if (!content) continue;
        const scope: MemoryScope = isValidScope(op.scope) ? op.scope : "preference";
        const key = normalizeKey(op.key || `${scope}.item`);
        const newId = createId("mem");
        nextMemories.push({
          id: newId,
          key,
          scope,
          content,
          status: "active",
          confidence: clampConfidence(op.confidence, 0.85),
          updated_at: nowIso,
          source_message: truncatedMessage,
        });
        pushAudit({
          action: "create",
          memory_id: newId,
          key,
          summary: `Created ${scope} memory "${key}".`,
          details: op.reason || content,
        });
        continue;
      }

      const previousContent = target.content;
      if (content) target.content = content;
      if (isValidScope(op.scope)) target.scope = op.scope;
      if (op.confidence !== undefined) {
        target.confidence = clampConfidence(op.confidence, target.confidence);
      }
      target.updated_at = nowIso;
      target.source_message = truncatedMessage;

      pushAudit({
        action: "update",
        memory_id: target.id,
        key: target.key,
        summary: `Updated "${target.key}" (${previousContent} -> ${target.content}).`,
        details: op.reason || "Refined existing active memory",
      });
      continue;
    }

    if (op.action === "create") {
      const content = (op.content ?? "").trim();
      if (!content) continue;
      const scope: MemoryScope = isValidScope(op.scope) ? op.scope : "preference";
      const key = normalizeKey(op.key || `${scope}.item`);

      // Guard against duplicate active key creating silent contradiction
      const existing = nextMemories.find(
        (m) => normalizeKey(m.key) === key && m.status === "active",
      );
      if (existing) {
        if (existing.content.trim().toLowerCase() === content.toLowerCase()) {
          // Just refresh confidence if higher
          const newConf = clampConfidence(op.confidence, existing.confidence);
          if (newConf > existing.confidence) {
            existing.confidence = newConf;
            existing.updated_at = nowIso;
            pushAudit({
              action: "update",
              memory_id: existing.id,
              key: existing.key,
              summary: `Reinforced confidence on "${existing.key}" to ${newConf.toFixed(2)}.`,
              details: op.reason || "Repeated by learner",
            });
          }
          continue;
        }
        // Treat same-key different content as a conflict resolution
        const newId = createId("mem");
        existing.status = "superseded";
        existing.superseded_by = newId;
        existing.updated_at = nowIso;
        nextMemories.push({
          id: newId,
          key,
          scope,
          content,
          status: "active",
          confidence: clampConfidence(op.confidence, 0.9),
          updated_at: nowIso,
          source_message: truncatedMessage,
        });
        pushAudit({
          action: "resolve_conflict",
          memory_id: newId,
          key,
          summary: `Superseded "${existing.content}" with "${content}".`,
          details: `old_id=${existing.id} · Auto-detected same-key conflict`,
        });
        continue;
      }

      const newId = createId("mem");
      nextMemories.push({
        id: newId,
        key,
        scope,
        content,
        status: "active",
        confidence: clampConfidence(op.confidence, 0.85),
        updated_at: nowIso,
        source_message: truncatedMessage,
      });
      pushAudit({
        action: "create",
        memory_id: newId,
        key,
        summary: `Created ${scope} memory "${key}".`,
        details: op.reason || content,
      });
    }
  }

  return {
    nextState: {
      schema_version: currentState.schema_version || SCHEMA_VERSION,
      user_id: currentState.user_id || "student_001",
      source_model: sourceModel,
      exported_at: nowIso,
      memories: nextMemories,
      audit_log: nextAudit,
    },
    appliedEntries,
  };
}

export function recordManualMemoryCreate(
  state: TutorState,
  input: {
    key: string;
    scope: MemoryScope;
    content: string;
    confidence: number;
  },
): TutorState {
  const nowIso = new Date().toISOString();
  const { nextState } = applyMemoryOperations(
    state,
    [
      {
        action: "create",
        key: input.key,
        scope: input.scope,
        content: input.content,
        confidence: input.confidence,
        reason: "Added manually in Memories ledger",
      },
    ],
    "Manual entry",
    state.source_model || DEFAULT_SOURCE_MODEL,
    nowIso,
  );
  return nextState;
}

export function recordManualMemoryUpdate(
  state: TutorState,
  targetId: string,
  updates: {
    content?: string;
    scope?: MemoryScope;
    confidence?: number;
  },
): TutorState {
  const nowIso = new Date().toISOString();
  const { nextState } = applyMemoryOperations(
    state,
    [
      {
        action: "update",
        target_id: targetId,
        content: updates.content,
        scope: updates.scope,
        confidence: updates.confidence,
        reason: "Edited manually in Memories ledger",
      },
    ],
    "Manual edit",
    state.source_model || DEFAULT_SOURCE_MODEL,
    nowIso,
  );
  return nextState;
}

export function recordManualMemoryDelete(
  state: TutorState,
  targetId: string,
): TutorState {
  const nowIso = new Date().toISOString();
  const { nextState } = applyMemoryOperations(
    state,
    [
      {
        action: "delete",
        target_id: targetId,
        reason: "Forgotten manually via Memories ledger",
      },
    ],
    "Manual forget request",
    state.source_model || DEFAULT_SOURCE_MODEL,
    nowIso,
  );
  return nextState;
}

export function recordManualMemoryRestore(
  state: TutorState,
  targetId: string,
): TutorState {
  const nowIso = new Date().toISOString();
  const target = state.memories.find((m) => m.id === targetId);
  if (!target || target.status === "active") return state;

  const nextMemories = state.memories.map((m) =>
    m.id === targetId
      ? { ...m, status: "active" as MemoryStatus, updated_at: nowIso }
      : m,
  );

  const entry: AuditLogEntry = {
    id: createId("aud"),
    timestamp: nowIso,
    action: "update",
    memory_id: target.id,
    key: target.key,
    summary: `Restored memory "${target.key}" from ${target.status} to active.`,
    details: "Manual restore in Memories ledger",
    source_model: state.source_model || DEFAULT_SOURCE_MODEL,
  };

  return {
    ...state,
    exported_at: nowIso,
    memories: nextMemories,
    audit_log: [...state.audit_log, entry],
  };
}

export function recordExportEvent(state: TutorState): TutorState {
  const nowIso = new Date().toISOString();
  const activeCount = state.memories.filter((m) => m.status === "active").length;
  const entry: AuditLogEntry = {
    id: createId("aud"),
    timestamp: nowIso,
    action: "export",
    summary: `Exported portable state (${activeCount} active, ${state.memories.length} total memories).`,
    details: `schema_version=${state.schema_version} · user_id=${state.user_id}`,
    source_model: state.source_model || DEFAULT_SOURCE_MODEL,
  };
  return {
    ...state,
    exported_at: nowIso,
    audit_log: [...state.audit_log, entry],
  };
}

export function validateImportedState(
  raw: unknown,
): { ok: true; state: TutorState } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "State JSON must be an object." };
  }

  const obj = raw as Record<string, unknown>;
  // Support pasting either a full TutorResponsePayload ({ state: ... }) or raw state directly
  const candidate =
    obj.state && typeof obj.state === "object" && !Array.isArray(obj.state)
      ? (obj.state as Record<string, unknown>)
      : obj;

  if (!Array.isArray(candidate.memories)) {
    return { ok: false, error: "Missing required array field: memories." };
  }
  if (!Array.isArray(candidate.audit_log)) {
    return { ok: false, error: "Missing required array field: audit_log." };
  }

  const nowIso = new Date().toISOString();
  const memories: MemoryItem[] = [];

  for (let i = 0; i < Math.min(candidate.memories.length, 500); i += 1) {
    const item = candidate.memories[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Invalid memory entry at index ${i}.` };
    }
    const m = item as Record<string, unknown>;
    if (typeof m.content !== "string" || !m.content.trim()) {
      return {
        ok: false,
        error: `Memory at index ${i} must have a non-empty content string.`,
      };
    }
    const scope: MemoryScope = isValidScope(m.scope) ? m.scope : "preference";
    const status: MemoryStatus = isValidStatus(m.status) ? m.status : "active";
    memories.push({
      id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : createId("mem"),
      key:
        typeof m.key === "string" && m.key.trim()
          ? normalizeKey(m.key)
          : normalizeKey(`${scope}.${i + 1}`),
      scope,
      content: m.content.trim().slice(0, 600),
      status,
      confidence: clampConfidence(m.confidence, 0.8),
      updated_at:
        typeof m.updated_at === "string" && !Number.isNaN(Date.parse(m.updated_at))
          ? m.updated_at
          : nowIso,
      superseded_by:
        typeof m.superseded_by === "string" ? m.superseded_by : undefined,
      source_message:
        typeof m.source_message === "string" ? m.source_message.slice(0, 240) : undefined,
    });
  }

  const audit_log: AuditLogEntry[] = [];
  for (let i = 0; i < Math.min(candidate.audit_log.length, 1000); i += 1) {
    const entry = candidate.audit_log[i];
    if (!entry || typeof entry !== "object") continue;
    const a = entry as Record<string, unknown>;
    if (!isValidAuditAction(a.action)) continue;
    audit_log.push({
      id: typeof a.id === "string" && a.id.trim() ? a.id.trim() : createId("aud"),
      timestamp:
        typeof a.timestamp === "string" && !Number.isNaN(Date.parse(a.timestamp))
          ? a.timestamp
          : nowIso,
      action: a.action,
      memory_id: typeof a.memory_id === "string" ? a.memory_id : undefined,
      key: typeof a.key === "string" ? a.key : undefined,
      summary:
        typeof a.summary === "string" && a.summary.trim()
          ? a.summary.trim().slice(0, 400)
          : `${a.action} event`,
      details: typeof a.details === "string" ? a.details.slice(0, 500) : undefined,
      source_model:
        typeof a.source_model === "string" ? a.source_model : undefined,
    });
  }

  return {
    ok: true,
    state: {
      schema_version:
        typeof candidate.schema_version === "string" && candidate.schema_version.trim()
          ? candidate.schema_version.trim()
          : SCHEMA_VERSION,
      user_id:
        typeof candidate.user_id === "string" && candidate.user_id.trim()
          ? candidate.user_id.trim().slice(0, 80)
          : "student_imported",
      source_model:
        typeof candidate.source_model === "string" && candidate.source_model.trim()
          ? candidate.source_model.trim().slice(0, 80)
          : DEFAULT_SOURCE_MODEL,
      exported_at:
        typeof candidate.exported_at === "string" &&
        !Number.isNaN(Date.parse(candidate.exported_at))
          ? candidate.exported_at
          : nowIso,
      memories,
      audit_log,
    },
  };
}

export function applyImportedState(
  currentState: TutorState,
  incoming: TutorState,
  mode: "replace" | "merge",
): TutorState {
  const nowIso = new Date().toISOString();
  const importEntry: AuditLogEntry = {
    id: createId("aud"),
    timestamp: nowIso,
    action: "import",
    summary:
      mode === "replace"
        ? `Imported portable state (${incoming.memories.length} memories) replacing local snapshot.`
        : `Merged portable state from ${incoming.user_id} (${incoming.memories.length} memories).`,
    details: `source_model=${incoming.source_model} · schema_version=${incoming.schema_version}`,
    source_model: incoming.source_model,
  };

  if (mode === "replace") {
    return {
      ...incoming,
      exported_at: nowIso,
      audit_log: [...incoming.audit_log, importEntry],
    };
  }

  // Merge: keep existing memories, supersede on conflicting active key, append unique audit entries
  const existingAuditIds = new Set(currentState.audit_log.map((a) => a.id));
  const mergedAudit: AuditLogEntry[] = [
    ...currentState.audit_log,
    ...incoming.audit_log.filter((a) => !existingAuditIds.has(a.id)),
  ];

  const mergedMemories = currentState.memories.map((m) => ({ ...m }));
  const existingMemIds = new Set(mergedMemories.map((m) => m.id));

  for (const incomingMem of incoming.memories) {
    if (existingMemIds.has(incomingMem.id)) continue;
    if (incomingMem.status === "active") {
      const conflict = mergedMemories.find(
        (m) =>
          m.status === "active" &&
          normalizeKey(m.key) === normalizeKey(incomingMem.key) &&
          m.content.trim().toLowerCase() !== incomingMem.content.trim().toLowerCase(),
      );
      if (conflict) {
        if (incomingMem.updated_at >= conflict.updated_at) {
          conflict.status = "superseded";
          conflict.superseded_by = incomingMem.id;
          mergedMemories.push({ ...incomingMem });
          mergedAudit.push({
            id: createId("aud"),
            timestamp: nowIso,
            action: "resolve_conflict",
            memory_id: incomingMem.id,
            key: incomingMem.key,
            summary: `Import superseded "${conflict.content}" with "${incomingMem.content}".`,
            details: `old_id=${conflict.id} · resolved by newer updated_at`,
            source_model: incoming.source_model,
          });
        } else {
          mergedMemories.push({
            ...incomingMem,
            status: "superseded",
            superseded_by: conflict.id,
          });
        }
        continue;
      }
    }
    mergedMemories.push({ ...incomingMem });
  }

  mergedAudit.push(importEntry);

  return {
    schema_version: incoming.schema_version || currentState.schema_version,
    user_id: currentState.user_id,
    source_model: currentState.source_model || incoming.source_model,
    exported_at: nowIso,
    memories: mergedMemories,
    audit_log: mergedAudit,
  };
}

export function createBlankState(userId = "student_001"): TutorState {
  return {
    schema_version: SCHEMA_VERSION,
    user_id: userId,
    source_model: DEFAULT_SOURCE_MODEL,
    exported_at: new Date().toISOString(),
    memories: [],
    audit_log: [],
  };
}

export function createSampleState(): TutorState {
  return {
    schema_version: SCHEMA_VERSION,
    user_id: "student_maya_01",
    source_model: DEFAULT_SOURCE_MODEL,
    exported_at: "2026-12-24T08:45:00.000Z",
    memories: [
      {
        id: "mem_lang_01",
        key: "language.preferred",
        scope: "language",
        content: "Prefers concise English explanations with occasional Hindi analogies.",
        status: "active",
        confidence: 0.96,
        updated_at: "2026-12-23T14:10:00.000Z",
        source_message: "Please explain concepts in clear English, with Hindi analogies when helpful.",
      },
      {
        id: "mem_mst_01",
        key: "mistake.sign_flip_chain_rule",
        scope: "mistake",
        content: "Frequently drops the negative sign when differentiating cos(u) with the chain rule.",
        status: "active",
        confidence: 0.92,
        updated_at: "2026-12-24T08:15:00.000Z",
        source_message: "I keep getting d/dx cos(3x) = 3 sin(3x) instead of negative.",
      },
      {
        id: "mem_gol_01",
        key: "goal.calculus_exam",
        scope: "goal",
        content: "Preparing for Calculus II midterm on integration by parts and Taylor series.",
        status: "active",
        confidence: 0.9,
        updated_at: "2026-12-22T18:30:00.000Z",
        source_message: "My Calc II midterm covers integration by parts and Taylor series next month.",
      },
      {
        id: "mem_prf_old",
        key: "preference.explanation_style",
        scope: "preference",
        content: "Prefers long formal proofs before seeing worked examples.",
        status: "superseded",
        confidence: 0.78,
        updated_at: "2026-12-21T11:05:00.000Z",
        superseded_by: "mem_prf_02",
        source_message: "Start with rigorous theorem proofs first.",
      },
      {
        id: "mem_prf_02",
        key: "preference.explanation_style",
        scope: "preference",
        content: "Prefers one short worked example first, then a brief intuition check question.",
        status: "active",
        confidence: 0.95,
        updated_at: "2026-12-24T08:40:00.000Z",
        source_message: "Actually, proofs first overwhelm me—show a quick worked example first, then quiz me.",
      },
      {
        id: "mem_prf_03",
        key: "preference.pacing",
        scope: "preference",
        content: "Likes answers under 6 bullet points without heavy notation walls.",
        status: "active",
        confidence: 0.82,
        updated_at: "2026-12-20T09:20:00.000Z",
        source_message: "Keep explanations compact so I can skim them on my tablet.",
      },
      {
        id: "mem_mst_02",
        key: "mistake.forgot_plus_c",
        scope: "mistake",
        content: "Occasionally omits the constant of integration + C on indefinite integrals.",
        status: "active",
        confidence: 0.76,
        updated_at: "2026-12-19T16:45:00.000Z",
        source_message: "Oops, forgot + C again on the practice sheet.",
      },
      {
        id: "mem_gol_02",
        key: "goal.python_scripts",
        scope: "goal",
        content: "Wants to check derivatives numerically using short Python snippets.",
        status: "active",
        confidence: 0.7,
        updated_at: "2026-12-18T10:15:00.000Z",
        source_message: "When useful, show a tiny Python snippet to verify answers.",
      },
    ],
    audit_log: [
      {
        id: "aud_001",
        timestamp: "2026-12-18T10:15:00.000Z",
        action: "create",
        memory_id: "mem_gol_02",
        key: "goal.python_scripts",
        summary: 'Created goal memory "goal.python_scripts".',
        details: "Learner asked to verify calculus answers with short Python snippets.",
        source_model: DEFAULT_SOURCE_MODEL,
      },
      {
        id: "aud_002",
        timestamp: "2026-12-19T16:45:00.000Z",
        action: "create",
        memory_id: "mem_mst_02",
        key: "mistake.forgot_plus_c",
        summary: 'Created mistake memory "mistake.forgot_plus_c".',
        details: "Recurring omission of + C on indefinite integrals.",
        source_model: DEFAULT_SOURCE_MODEL,
      },
      {
        id: "aud_003",
        timestamp: "2026-12-20T09:20:00.000Z",
        action: "create",
        memory_id: "mem_prf_03",
        key: "preference.pacing",
        summary: 'Created preference memory "preference.pacing".',
        details: "Compact answers under 6 bullet points.",
        source_model: DEFAULT_SOURCE_MODEL,
      },
      {
        id: "aud_004",
        timestamp: "2026-12-21T11:05:00.000Z",
        action: "create",
        memory_id: "mem_prf_old",
        key: "preference.explanation_style",
        summary: 'Created preference memory "preference.explanation_style".',
        details: "Initial preference for formal proofs before examples.",
        source_model: DEFAULT_SOURCE_MODEL,
      },
      {
        id: "aud_005",
        timestamp: "2026-12-22T18:30:00.000Z",
        action: "create",
        memory_id: "mem_gol_01",
        key: "goal.calculus_exam",
        summary: 'Created goal memory "goal.calculus_exam".',
        details: "Midterm target covering integration by parts and Taylor series.",
        source_model: DEFAULT_SOURCE_MODEL,
      },
      {
        id: "aud_006",
        timestamp: "2026-12-23T14:10:00.000Z",
        action: "create",
        memory_id: "mem_lang_01",
        key: "language.preferred",
        summary: 'Created language memory "language.preferred".',
        details: "English with occasional Hindi analogies.",
        source_model: DEFAULT_SOURCE_MODEL,
      },
      {
        id: "aud_007",
        timestamp: "2026-12-24T08:15:00.000Z",
        action: "create",
        memory_id: "mem_mst_01",
        key: "mistake.sign_flip_chain_rule",
        summary: 'Created mistake memory "mistake.sign_flip_chain_rule".',
        details: "Dropped negative sign differentiating cos(3x).",
        source_model: DEFAULT_SOURCE_MODEL,
      },
      {
        id: "aud_008",
        timestamp: "2026-12-24T08:40:00.000Z",
        action: "resolve_conflict",
        memory_id: "mem_prf_02",
        key: "preference.explanation_style",
        summary:
          'Superseded "Prefers long formal proofs before seeing worked examples." with "Prefers one short worked example first, then a brief intuition check question.".',
        details: "old_id=mem_prf_old · User explicitly switched explanation preference",
        source_model: DEFAULT_SOURCE_MODEL,
      },
    ],
  };
}
