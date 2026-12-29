# Veiffy — Persistent & Portable Memory Tutor

**LearningPanda National AI Agents Hackathon 2026 · Problem Statement PS08**

Veiffy is an AI tutor prototype that maintains a learner's durable goals, preferences, language choices, and recurring mistakes across sessions. It gives learners visibility and control through a memory ledger, conflict resolution, an append-only audit log, JSON import/export, and an optional encrypted browser vault.

## Features
- **Persistent learning memory:** Stores durable learner context and resolves conflicting or superseded memories.
- **Context packing:** Ranks active memories and includes only those that fit the configured character budget.
- **Audit log:** Records memory creation, updates, conflict resolution, deletion, import, and export events.
- **Portable JSON:** Export a learner state and import it in another browser or compatible app.
- **Optional local vault:** Uses the browser Web Crypto API with PBKDF2-SHA256 and AES-256-GCM to encrypt the saved snapshot at rest.
- **Tutor workspace:** Chat with the tutor, inspect packed context and response JSON, and revisit saved sessions.

## Tech stack
React, TypeScript, Vite, Tailwind CSS, Express, and Google's Gemini API (@google/genai).

## Run locally
Requirements: Node.js 22 or newer and npm.

```bash
git clone https://github.com/vedantika-kulkarni26583-droid/veiffy--recall-tutor.git
cd veiffy--recall-tutor
npm install
```

Create a local environment file and add your own Gemini API key:

```bash
cp .env.example .env
```

Then open .env and set GEMINI_API_KEY. Never commit this file or paste the key into frontend code.

Start the development server:

```bash
npm run dev
```

Open http://localhost:3000.

## Production build
```bash
npm run lint
npm run build
npm start
```

The Express server serves the built frontend when NODE_ENV=production. Configure GEMINI_API_KEY and PORT in the deployment environment.

## Security and privacy
- Gemini requests are made by the Express backend. The API key is read from the server environment and must never be exposed in browser code.
- The server currently applies a basic **in-memory per-IP limit of 20 tutor requests per minute**. This is a single-process safeguard, not a distributed production rate limiter; it resets on restart and does not coordinate across multiple instances.
- Public demo traffic can consume the deployment's shared Gemini quota. Set provider-side quotas and spending limits, and monitor usage.
- Guest-mode memory is stored in browser localStorage without encryption. The optional vault encrypts the local snapshot at rest; it does not encrypt data while the tutor request is being processed or sent to Gemini.
- A forgotten vault passphrase cannot be recovered. Export a JSON backup before enabling the vault and keep it somewhere safe.
- Do not store highly sensitive personal information in the demo.

## Project status
This repository is a hackathon prototype and portfolio project. Review deployment settings, API quotas, and browser storage behavior before using it with real student data or exposing it to production traffic.