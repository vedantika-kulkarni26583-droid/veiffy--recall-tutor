import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import {
  applyMemoryOperations,
  computeMetrics,
  packMemories,
  validateImportedState,
} from "./src/lib/memoryEngine.ts";
import type {
  MemoryOperation,
  TutorResponsePayload,
} from "./src/types/memory.ts";
import {
  DEFAULT_SOURCE_MODEL,
  DEFAULT_TOKEN_BUDGET_CHARS,
  MAX_TOKEN_BUDGET_CHARS,
  MIN_TOKEN_BUDGET_CHARS,
} from "./src/types/memory.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = DEFAULT_SOURCE_MODEL;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const TUTOR_SYSTEM_INSTRUCTION = `You are a Persistent & Portable Long-Term Memory Tutor Agent (PS08).

You have two clean responsibilities on every turn:
1. Respond to the student naturally, helpfully, and accurately as a tutor, strictly honoring ONLY the PACKED_ACTIVE_MEMORIES provided within TOKEN_BUDGET_CHARS.
2. Decide exact durable memory operations to maintain student memory across sessions.

Strict memory extraction rules:
- Durable scopes ONLY: "preference" (how the learner likes to be taught), "goal" (learning targets/exams/projects), "mistake" (recurring conceptual or procedural errors), "language" (preferred teaching language/bilingual style).
- IGNORE transient chit-chat (greetings, "thanks", "ok", weather, jokes, one-off moods) unless it reveals a durable learning preference, goal, mistake, or language. Return operations: [] for pure chit-chat.
- CONFLICT RESOLUTION: If USER_MESSAGE contradicts an existing active memory on the same key or topic (for example switching explanation style, changing language, or changing exam goal), emit action "resolve_conflict" with target_id set to that active memory's exact id (and matching key/scope), plus the new content. Do NOT emit a duplicate "create" when superseding.
- EXPLICIT FORGET/DELETE: If the user explicitly asks you to forget, remove, or delete a stored memory (by topic, key, or description), emit action "delete" with target_id set to that active memory's exact id. Emit multiple delete operations if multiple memories match the request.
- UPDATE: If USER_MESSAGE refines or clarifies an existing active memory without contradicting it, emit action "update" with target_id set to that active memory's exact id.
- CREATE: Only when USER_MESSAGE reveals a brand-new durable learning fact that does not conflict with an existing active memory key/topic. Use concise dot-separated keys such as "language.preferred", "preference.examples", "goal.linear_algebra", or "mistake.integration_signs".
- Set confidence between 0.0 and 1.0 (use 0.90–0.98 for explicit user statements, 0.70–0.85 for clearly observed mistakes).
- Keep tutor_reply clear, warm, concise, and tailored to the packed memories (e.g., if language preference or pacing is in PACKED_ACTIVE_MEMORIES, follow it immediately).`;

const TUTOR_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    tutor_reply: {
      type: "string",
      description:
        "The tutor response tailored strictly to PACKED_ACTIVE_MEMORIES and addressing USER_MESSAGE.",
    },
    operations: {
      type: "array",
      description:
        "Zero or more durable memory mutations inferred strictly from USER_MESSAGE. Empty array for transient chit-chat.",
      items: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["create", "update", "resolve_conflict", "delete"],
          },
          target_id: {
            type: "string",
            description:
              "Exact id of an existing active memory for update, resolve_conflict, or delete.",
          },
          key: {
            type: "string",
            description:
              "Normalized dot-separated topic key (e.g., preference.explanation_style).",
          },
          scope: {
            type: "string",
            enum: ["preference", "goal", "mistake", "language"],
          },
          content: {
            type: "string",
            description:
              "Concise single-sentence durable memory statement (required for create, update, resolve_conflict).",
          },
          confidence: {
            type: "number",
            description: "Confidence score from 0.0 to 1.0.",
          },
          reason: {
            type: "string",
            description: "Short explanation of why this memory operation is applied.",
          },
        },
        required: ["action", "reason"],
      },
    },
  },
  required: ["tutor_reply", "operations"],
};

interface RecentTurnInput {
  role: "user" | "assistant";
  content: string;
}

function sanitizeHistory(raw: unknown): RecentTurnInput[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: RecentTurnInput[] = [];
  for (const item of raw.slice(-8)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (obj.role !== "user" && obj.role !== "assistant") continue;
    if (typeof obj.content !== "string" || !obj.content.trim()) continue;
    cleaned.push({
      role: obj.role,
      content: obj.content.trim().slice(0, 1200),
    });
  }
  return cleaned;
}

function formatApiError(error: unknown): { status: number; message: string } {
  const errObj = error as { status?: number; message?: string };
  const rawMessage = errObj?.message || "Unexpected error calling Gemini API.";
  const status = typeof errObj?.status === "number" ? errObj.status : 500;

  if (
    status === 401 ||
    status === 403 ||
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("PERMISSION_DENIED")
  ) {
    return {
      status: 403,
      message:
        "Gemini API key was rejected. Please check your key in Settings > Secrets.",
    };
  }
  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Gemini API rate limit or quota reached. Please wait a moment and try again, or check your key quota in Settings > Secrets.",
    };
  }
  if (status >= 500) {
    return {
      status: 502,
      message: "The tutor service encountered an unexpected error. Please try again.",
    };
  }
  return {
    status: status >= 400 && status < 500 ? status : 400,
    message: rawMessage,
  };
}

async function callGeminiWithRetry(promptText: string) {
  let attempt = 0;
  while (true) {
    try {
      return await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: TUTOR_SYSTEM_INSTRUCTION,
        input: promptText,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: TUTOR_RESPONSE_SCHEMA,
        },
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (attempt < 1 && (status === 429 || status === 503)) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 900));
        continue;
      }
      throw error;
    }
  }
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_TRACKED_IPS = 2_000;
const requestLogByIp = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (requestLogByIp.get(ip) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestLogByIp.set(ip, recent);
    return true;
  }

  recent.push(now);
  requestLogByIp.set(ip, recent);

  // Prune stale entries periodically so memory stays bounded on public traffic
  if (requestLogByIp.size > MAX_TRACKED_IPS) {
    for (const [trackedIp, timestamps] of requestLogByIp.entries()) {
      const alive = timestamps.filter((ts) => ts > cutoff);
      if (alive.length === 0) {
        requestLogByIp.delete(trackedIp);
      } else {
        requestLogByIp.set(trackedIp, alive);
      }
    }
  }
  return false;
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

app.use(express.json({ limit: "2mb" }));

// Handle malformed JSON or oversized bodies cleanly without stack traces
app.use(
  (
    err: { status?: number; type?: string },
    _req: Request,
    res: Response,
    next: express.NextFunction,
  ) => {
    if (err && (err.type === "entity.parse.failed" || err.status === 400)) {
      res.status(400).json({ error: "Invalid JSON request body." });
      return;
    }
    if (err && err.type === "entity.too.large") {
      res.status(413).json({ error: "Request body exceeds the 2 MB limit." });
      return;
    }
    next(err);
  },
);

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true, model: MODEL_NAME });
});

app.post("/api/tutor", async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  if (isRateLimited(clientIp)) {
    res.status(429).json({
      error: "Too many tutor requests. Please wait a minute and try again.",
    });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error:
        "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const userMessage =
    typeof body.userMessage === "string" ? body.userMessage.trim() : "";

  if (!userMessage) {
    res.status(400).json({ error: "userMessage must be a non-empty string." });
    return;
  }
  if (userMessage.length > 4000) {
    res.status(400).json({
      error: "userMessage exceeds maximum length of 4,000 characters.",
    });
    return;
  }

  const parsedBudget = Number(body.tokenBudgetChars ?? DEFAULT_TOKEN_BUDGET_CHARS);
  const tokenBudgetChars = Number.isFinite(parsedBudget)
    ? Math.min(
        MAX_TOKEN_BUDGET_CHARS,
        Math.max(MIN_TOKEN_BUDGET_CHARS, Math.floor(parsedBudget)),
      )
    : DEFAULT_TOKEN_BUDGET_CHARS;

  const validated = validateImportedState(body.currentState);
  if (!validated.ok) {
    res.status(400).json({ error: `Invalid currentState: ${validated.error}` });
    return;
  }

  const currentState = validated.state;
  const recentHistory = sanitizeHistory(body.recentHistory);

  // Deterministic packing BEFORE prompt construction so only highest-priority
  // active memories within TOKEN_BUDGET_CHARS steer the tutor reply.
  const prePack = packMemories(currentState.memories, tokenBudgetChars);
  const packedContextText =
    prePack.packed_items.length > 0
      ? prePack.entries
          .filter((e) => e.included)
          .map((e) => e.serialized)
          .join("\n")
      : "(none fit within current budget)";

  const activeRegistry = currentState.memories
    .filter((m) => m.status === "active")
    .map((m) => ({
      id: m.id,
      key: m.key,
      scope: m.scope,
      content: m.content,
      confidence: m.confidence,
    }));

  const historyBlock =
    recentHistory.length > 0
      ? recentHistory
          .map((t) => `${t.role === "user" ? "STUDENT" : "TUTOR"}: ${t.content}`)
          .join("\n")
      : "(no prior turns in this session)";

  const promptText = [
    `TOKEN_BUDGET_CHARS: ${tokenBudgetChars}`,
    "",
    `PACKED_ACTIVE_MEMORIES (${prePack.packed_chars}/${tokenBudgetChars} chars — use ONLY these to personalize tutor_reply):`,
    packedContextText,
    "",
    `ACTIVE_MEMORY_REGISTRY_FOR_CONFLICT_AND_DELETE_CHECKS (JSON):`,
    JSON.stringify(activeRegistry),
    "",
    `RECENT_CONVERSATION:`,
    historyBlock,
    "",
    `USER_MESSAGE:`,
    userMessage,
  ].join("\n");

  try {
    const interaction = await callGeminiWithRetry(promptText);
    const rawOutput = interaction.output_text?.trim();
    if (!rawOutput) {
      res.status(502).json({
        error: "Gemini returned an empty response. Please try again.",
      });
      return;
    }

    let parsed: { tutor_reply?: unknown; operations?: unknown };
    try {
      parsed = JSON.parse(rawOutput);
    } catch {
      res.status(502).json({
        error: "Gemini returned malformed JSON. Please try again.",
      });
      return;
    }

    const tutorReply =
      typeof parsed.tutor_reply === "string" && parsed.tutor_reply.trim()
        ? parsed.tutor_reply.trim()
        : "I processed your message and updated your learning memory.";

    const rawOps = Array.isArray(parsed.operations) ? parsed.operations : [];
    const safeOps: MemoryOperation[] = rawOps
      .filter((op): op is MemoryOperation => {
        if (!op || typeof op !== "object") return false;
        const action = (op as { action?: unknown }).action;
        return (
          action === "create" ||
          action === "update" ||
          action === "resolve_conflict" ||
          action === "delete"
        );
      })
      .slice(0, 12);

    const { nextState } = applyMemoryOperations(
      currentState,
      safeOps,
      userMessage,
      MODEL_NAME,
    );
    const metrics = computeMetrics(nextState, tokenBudgetChars);

    // Return the exact PS08 JSON contract
    const payload: TutorResponsePayload = {
      tutor_reply: tutorReply,
      state: nextState,
      metrics,
    };

    res.json(payload);
  } catch (error) {
    console.error("[/api/tutor] Error:", error);
    const formatted = formatApiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  const distPath = path.resolve(__dirname, "dist");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Recall Tutor server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
