export type MemoryScope = "preference" | "goal" | "mistake" | "language";

export type MemoryStatus = "active" | "superseded" | "deleted";

export type AuditAction =
  | "create"
  | "update"
  | "resolve_conflict"
  | "delete"
  | "import"
  | "export";

export interface MemoryItem {
  id: string;
  key: string;
  scope: MemoryScope;
  content: string;
  status: MemoryStatus;
  confidence: number;
  updated_at: string;
  superseded_by?: string;
  source_message?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditAction;
  memory_id?: string;
  key?: string;
  summary: string;
  details?: string;
  source_model?: string;
}

export interface TutorState {
  schema_version: string;
  user_id: string;
  source_model: string;
  exported_at: string;
  memories: MemoryItem[];
  audit_log: AuditLogEntry[];
}

export interface TutorMetrics {
  raw_chars: number;
  packed_chars: number;
  active_count: number;
  superseded_count: number;
  deleted_count: number;
}

export interface TutorResponsePayload {
  tutor_reply: string;
  state: TutorState;
  metrics: TutorMetrics;
}

export interface PackedMemoryEntry {
  item: MemoryItem;
  serialized: string;
  char_cost: number;
  priority_score: number;
  included: boolean;
  reason: string;
}

export interface PackedMemoryReport {
  budget_chars: number;
  raw_chars: number;
  packed_chars: number;
  packed_items: MemoryItem[];
  deferred_items: MemoryItem[];
  entries: PackedMemoryEntry[];
}

export type MemoryOperationType =
  | "create"
  | "update"
  | "resolve_conflict"
  | "delete";

export interface MemoryOperation {
  action: MemoryOperationType;
  target_id?: string;
  key?: string;
  scope?: MemoryScope;
  content?: string;
  confidence?: number;
  reason: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  token_budget_chars?: number;
  response_payload?: TutorResponsePayload;
  applied_actions?: Array<{
    action: AuditAction;
    key?: string;
    summary: string;
  }>;
  packed_keys?: string[];
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  turns: ChatTurn[];
}

export const MEMORY_SCOPES: readonly MemoryScope[] = [
  "preference",
  "goal",
  "mistake",
  "language",
];

export const MEMORY_STATUSES: readonly MemoryStatus[] = [
  "active",
  "superseded",
  "deleted",
];

export const AUDIT_ACTIONS: readonly AuditAction[] = [
  "create",
  "update",
  "resolve_conflict",
  "delete",
  "import",
  "export",
];

export const SCHEMA_VERSION = "1.0";
export const DEFAULT_SOURCE_MODEL = "gemini-helium";
export const DEFAULT_TOKEN_BUDGET_CHARS = 520;
export const MIN_TOKEN_BUDGET_CHARS = 80;
export const MAX_TOKEN_BUDGET_CHARS = 4000;
