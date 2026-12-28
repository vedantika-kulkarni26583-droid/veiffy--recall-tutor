import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { requireFirebaseAuth, type AuthenticatedRequest } from './server/auth.ts';
import {
  extractDurableMemories,
  generatePersonalizedTutorReply,
  sanitizeMemoryError,
} from './server/gemini.ts';
import {
  LIMITS,
  type MemoryCategory,
  type MessageRole,
} from './src/types/models.ts';

const VALID_CATEGORIES = new Set<MemoryCategory>([
  'learning_preferences',
  'weak_topics',
  'goals',
  'previous_misconceptions',
]);

function validateRecentTurns(
  raw: unknown
): Array<{ role: MessageRole; content: string }> {
  if (!Array.isArray(raw)) return [];
  const result: Array<{ role: MessageRole; content: string }> = [];
  for (const item of raw.slice(-12)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { role?: unknown; content?: unknown };
    if (rec.role !== 'user' && rec.role !== 'assistant') continue;
    if (typeof rec.content !== 'string') continue;
    const content = rec.content.trim().slice(0, LIMITS.MESSAGE_CONTENT_MAX);
    if (!content) continue;
    result.push({ role: rec.role, content });
  }
  return result;
}

function validateMemories(
  raw: unknown
): Array<{ id: string; category: MemoryCategory; content: string }> {
  if (!Array.isArray(raw)) return [];
  const result: Array<{ id: string; category: MemoryCategory; content: string }> = [];
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { id?: unknown; category?: unknown; content?: unknown };
    if (typeof rec.id !== 'string' || !LIMITS.ID_PATTERN.test(rec.id) || rec.id.length > LIMITS.ID_MAX) {
      continue;
    }
    if (typeof rec.category !== 'string' || !VALID_CATEGORIES.has(rec.category as MemoryCategory)) {
      continue;
    }
    if (typeof rec.content !== 'string') continue;
    const content = rec.content.trim().slice(0, LIMITS.MEMORY_CONTENT_MAX);
    if (content.length < LIMITS.MEMORY_CONTENT_MIN) continue;
    result.push({
      id: rec.id,
      category: rec.category as MemoryCategory,
      content,
    });
  }
  return result;
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post(
    '/api/tutor/chat',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {
        message?: unknown;
        recentTurns?: unknown;
        studentMemories?: unknown;
      };

      if (typeof body?.message !== 'string') {
        res.status(400).json({ error: 'Please enter a valid question.' });
        return;
      }

      const message = body.message.trim();
      if (!message || message.length > LIMITS.MESSAGE_CONTENT_MAX) {
        res.status(400).json({
          error: `Messages must be between 1 and ${LIMITS.MESSAGE_CONTENT_MAX} characters.`,
        });
        return;
      }

      const recentTurns = validateRecentTurns(body.recentTurns);
      const studentMemories = validateMemories(body.studentMemories);

      try {
        const result = await generatePersonalizedTutorReply({
          message,
          recentTurns,
          studentMemories,
        });
        res.json(result);
      } catch (error) {
        const formatted = sanitizeMemoryError(error);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.post(
    '/api/memory/extract',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {
        userMessage?: unknown;
        assistantReply?: unknown;
        existingMemories?: unknown;
      };

      if (typeof body?.userMessage !== 'string' || typeof body?.assistantReply !== 'string') {
        res.status(400).json({ error: 'Invalid memory extraction request.' });
        return;
      }

      const userMessage = body.userMessage.trim().slice(0, LIMITS.MESSAGE_CONTENT_MAX);
      const assistantReply = body.assistantReply.trim().slice(0, LIMITS.MESSAGE_CONTENT_MAX);
      if (!userMessage) {
        res.status(400).json({ error: 'Student message cannot be empty.' });
        return;
      }

      const existingMemories = validateMemories(body.existingMemories);

      try {
        const result = await extractDurableMemories({
          userMessage,
          assistantReply,
          existingMemories,
        });
        res.json(result);
      } catch (error) {
        const formatted = sanitizeMemoryError(error);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Clean JSON error handler for malformed JSON bodies
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Veiffy Memory Tutor server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
