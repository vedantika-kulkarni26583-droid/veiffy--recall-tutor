# Veiffy (Recall Tutor) — Persistent & Portable Memory Tutor

> **LearningPanda National AI Agents Hackathon 2026 — Problem Statement PS08**

**Veiffy** is a privacy-first AI tutor agent that remembers a learner's goals, preferences, and recurring mistakes across sessions—while giving users full transparency and control via an append-only Audit Log, one-click Forget, JSON Portability, and an optional client-side encrypted Lock Vault.

## Key Features
* **Persistent Long-Term Memory:** Tracks active learner goals, preferred explanation styles, and recurring mistakes with automatic conflict resolution (superseded memories are preserved in history).
* **Append-Only Audit Log:** Records every memory `create`, `resolve_conflict`, `delete` (Forget), and `export` event with timestamps.
* **JSON Portability:** Export and inspect your complete memory state and audit log in a clean, schema-versioned JSON file (`recall-tutor-*.json`).
* **Optional Local Encrypted Vault:** Guests can start immediately without signing in. Users can optionally lock their memories in the browser using **Web Crypto API (`PBKDF2-SHA256`, 210,000 iterations + `AES-256-GCM`)**.
* **UI Polish:** Includes a **Dark Mode switch**, **previous history viewing**, and a refreshed vibrant **Veiffy** brand header.

## Local Setup / How to Run
Make sure you have [Node.js](https://nodejs.org/) (for `npm`) or [Bun](https://bun.sh/) installed, then clone the repository and start the dev server:
```bash
# 1. Clone the repository
git clone https://github.com/vedantika-kulkarni26583-droid/veiffy--recall-tutor.git
cd veiffy--recall-tutor

# 2. Install dependencies
bun install    # or: npm install

# 3. Start the development server
bun run dev    # or: npm run dev
```

## Security & Privacy Notes
- **Server-Side Gemini API:** All Gemini API calls run on the server (`server.ts`) via `@google/genai`—no API keys are hardcoded in frontend files, and `.env` / `.env.local` are excluded via `.gitignore`.
- **Shared API Quota:** Because guests can chat immediately without logging in, public demo traffic shares the server's Gemini API key. Per-IP rate limiting is recommended alongside a monthly spend cap in Google Cloud / AI Studio.
- **Vault Trade-Off & Live Prompts:** Local vault encryption protects data *at rest* in the browser. Forgotten passphrases cannot be recovered (users are reminded to export a JSON backup). Active memories are sent to the server and Gemini during live tutor turns. 
