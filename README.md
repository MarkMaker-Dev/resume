# Resume Studio

> **One master resume. Every opportunity.**

A Google Docs-inspired resume workspace with semantic Tiptap editing, Master/Tailored resume lineage, evidence-grounded AI tailoring recommendations, and Playwright PDF export.

See [TECHNICAL_PRD.md](./TECHNICAL_PRD.md) for the full architecture, database schema, API contracts, and security specifications.

## Prerequisites

- Node.js 20+ and `pnpm`
- A [Supabase](https://supabase.com/) project (Auth + PostgreSQL)
- A [Google AI Studio (Gemini)](https://aistudio.google.com/) API key (free tier supported with `gemini-3.8-flash`)

## Quick Start

1. **Install dependencies:**
   ```bash
   pnpm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your Supabase and Gemini credentials (`GEMINI_API_KEY`):
   ```bash
   cp .env.example .env.local
   ```

3. **Run database migrations:**
   Apply `supabase/migrations/0001_initial_schema.sql` via the Supabase SQL Editor or Supabase CLI (`supabase db push`).

4. **Local PDF export browser:**
   For local development, set `CHROMIUM_EXECUTABLE_PATH` in `.env.local` to your local Chrome/Edge/Chromium binary (e.g. `C:\Program Files\Google\Chrome\Application\chrome.exe` on Windows), or install Playwright Chromium.

5. **Run the development server:**
   ```bash
   pnpm dev
   ```

## Scripts

- `pnpm dev` — Start Next.js dev server
- `pnpm build` — Production build
- `pnpm typecheck` — Run `tsc --noEmit`
- `pnpm lint` — Run ESLint
- `pnpm test` — Run Vitest unit tests
