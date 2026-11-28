# TECHNICAL PRODUCT REQUIREMENTS DOCUMENT (Technical PRD)

# Resume Studio — Technical Specification

| Document Metadata | Details |
|---|---|
| **Product Name** | Resume Studio |
| **Source PRD** | `Learning _ Development.url` (PRD v1.0, Nov 28, 2026) |
| **Technical PRD Version** | 1.0 |
| **Status** | Ready for Engineering Review & Task Breakdown |
| **Target Platform** | Web Application (Desktop-first responsive SaaS) |
| **Core Stack** | Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Tiptap (ProseMirror), Supabase (PostgreSQL + Auth + Storage), OpenAI API (Structured Outputs), Playwright/Chromium, Zod, Vercel, Sentry, PostHog |

---

## 1. Purpose, Scope & Architectural Invariants

This Technical PRD translates the Resume Studio Product Requirements Document into concrete system architecture, data models, editor schemas, AI orchestration contracts, PDF rendering pipelines, API specifications, security controls, and verification criteria.

### 1.1 MVP Scope Boundaries (MoSCoW Mapping)

| Classification | Included Capabilities | Technical Boundary |
|---|---|---|
| **Must Have (MVP)** | Auth (email/password, OAuth, password reset), Workspace & Resume Management (CRUD, search, sort, star, duplicate, master designation), Hybrid Google-Docs-style Tiptap Editor with autosave, AI Tailoring (JD extraction, gap analysis, per-recommendation accept/reject/edit, apply to new cloned document), PDF Export (A4 & US Letter, selectable text) | Single-user private workspaces only; light mode only; English UI |
| **Should Have (Post-MVP / Phase 2+)** | Document version history snapshots, restore previous versions, DOCX import/export, multiple resume templates | Schema supports `resume_versions` and `document_settings.templateId` from Day 1 so Phase 2 requires no breaking migrations |
| **Could Have (Future)** | Real-time collaboration, shared resume links, cover letter generation | Out of MVP critical path; editor avoids Yjs/CRDT overhead in MVP |
| **Won't Have (Explicitly Excluded)** | Job listings/discovery, application tracking CRM, recruiter portals, template marketplace | Do not build data tables or UI affordances for these domains |

### 1.2 Non-Negotiable System Invariants

1. **Master Resume Immutability During Tailoring:** Applying AI recommendations **must never** mutate the `source_resume_id` record. Tailoring must always produce or update a distinct `tailored` resume record linked via `parent_resume_id`.
2. **Zero AI Fabrication:** The AI layer operates strictly as a recommendation engine constrained by Zod/JSON schemas. It must never fabricate employers, dates, degrees, certifications, or unverified skills, and must emit `clarify` recommendations when evidence is absent.
3. **User-Owned Tenancy:** Every persistent user entity (`resumes`, `resume_versions`, `tailoring_sessions`, `ai_recommendations`, exported artifacts) must enforce ownership via PostgreSQL Row Level Security (RLS) **and** server-side authorization checks.
4. **Server-Side Secrets:** OpenAI API keys and Supabase service-role credentials must never be bundled into client JS or exposed in network responses.
5. **Single Rendering Truth:** What the user sees on the Tiptap/HTML canvas and what Playwright renders to PDF must share the same typography, margins, spacing tokens, and CSS `@page` print rules.

---

## 2. System Architecture & Component Topology

### 2.1 High-Level Architecture

```mermaid
flowchart TB
    subgraph Client["Browser (Next.js Client Components)"]
        UI["Workspace & Navigation UI (shadcn/ui + Tailwind)"]
        Editor["Tiptap / ProseMirror Hybrid Editor"]
        AIPanel["Contextual AI Tailoring Panel"]
        Autosave["Autosave & Offline Recovery Manager"]
    end

    subgraph EdgeServer["Vercel / Next.js App Router (Server)"]
        MW["Auth & Session Middleware (@supabase/ssr)"]
        RSC["Server Components (Workspace, Editor Hydration)"]
        API["REST Route Handlers (/api/*) + Zod Validation"]
        TailorSvc["AI Tailoring Orchestrator"]
        PDFSvc["PDF Export Renderer (Playwright / Chromium)"]
    end

    subgraph External["Managed Services"]
        SupaAuth["Supabase Auth"]
        PG["Supabase PostgreSQL + RLS"]
        SupaStore["Supabase Storage (Optional PDF/Assets)"]
        OAI["OpenAI API (Structured Outputs)"]
        Sentry["Sentry (Errors & Tracing)"]
        PH["PostHog (Product Analytics)"]
    end

    UI --> MW
    Editor --> Autosave --> API
    AIPanel --> API
    MW --> SupaAuth
    RSC --> PG
    API --> PG
    API --> TailorSvc --> OAI
    API --> PDFSvc
    PDFSvc -.-> SupaStore
    EdgeServer --> Sentry
    Client --> Sentry
    Client --> PH
    EdgeServer --> PH
```

### 2.2 Hosting & Runtime Topology Considerations

- **Application Tier (Next.js 15+ App Router on Vercel):**
  - UI routes use React Server Components for initial authenticated data fetching and Client Components for interactive editor/AI surfaces.
  - API routes run in the **Node.js runtime** (not Edge runtime) where database pooling, OpenAI SDK calls, or Chromium PDF rendering are required.
- **PDF Rendering Runtime Constraint:**
  - Full Playwright + Chromium binaries exceed default serverless function size limits (~250 MB unzipped on Vercel).
  - **Recommended MVP Deployment Pattern:** Use `playwright-core` paired with `@sparticuz/chromium` in a dedicated Node.js route handler configured with `maxDuration = 60` and elevated memory (e.g., 1024–2048 MB), **or** isolate the PDF renderer behind an internal microservice/container (e.g., Fly.io / Cloud Run / Railway) invoked over an authenticated server-to-server call if Vercel bundle limits are hit. The internal `PdfRenderer` interface must abstract the transport so either deployment works transparently.

---

## 3. Authentication, Authorization & Security

### 3.1 Authentication Flows (Supabase Auth)

- **Supported Methods:** Email + Password (with email verification), OAuth (e.g., Google), and Password Reset via time-limited recovery link.
- **Session Handling:** Use `@supabase/ssr` with HTTP-only, `Secure`, `SameSite=Lax` cookies. Never store JWTs in `localStorage`.
- **Middleware (`src/middleware.ts`):**
  - Refreshes expired Supabase auth tokens on every request.
  - Protects all app routes (`/dashboard`, `/resumes`, `/starred`, `/settings`, `/editor/*`) and redirects unauthenticated users to `/login?next=<encoded_path>`.
  - Redirects authenticated users away from `/login` and `/signup` to `/dashboard`.
  - API routes must independently verify `supabase.auth.getUser()` (not `getSession()`, which does not revalidate the JWT against Supabase Auth) and return `401 Unauthorized` when missing/invalid.

### 3.2 Authorization & Data Isolation

- **Defense in Depth:**
  1. **PostgreSQL RLS:** Enabled and forced on every user table (`users`, `resumes`, `resume_versions`, `tailoring_sessions`, `ai_recommendations`).
  2. **Explicit Server Queries:** Route handlers scope queries by `user_id = user.id` and return `404 Not Found` (avoiding `403` ID enumeration) if a document does not exist or belongs to another user.
  3. **Service Role Restrictions:** Never use the Supabase `service_role` key in user-facing request paths. Reserve it strictly for administrative/account-deletion jobs if needed.

### 3.3 Security Controls & Rate Limiting

- **Input Validation:** Every API route parses request bodies and query params through strict **Zod** schemas with explicit character/byte bounds (e.g., `job_description` max 25,000 chars; `content_json` max 2 MB; `title` max 200 chars).
- **XSS & HTML Sanitization:**
  - Primary storage is Tiptap ProseMirror JSON, not raw HTML.
  - When converting ProseMirror JSON to HTML for Playwright PDF rendering, use Tiptap's deterministic server-side HTML serializer (`@tiptap/html/server`) with a strict allowlist of extensions/nodes/attributes, disabling arbitrary HTML injection and blocking external network requests inside Chromium (`page.route` aborting non-local/non-data URLs).
- **Rate Limiting:**
  - Apply sliding-window rate limits (e.g., Upstash Redis or Postgres-backed limiter) keyed by `user_id` and IP:
    - `/api/tailoring/analyze`: e.g., 10 requests / hour and 30 requests / day per user (protects OpenAI spend).
    - `/api/resumes/:id/export`: e.g., 20 requests / 10 minutes per user (protects Chromium CPU/RAM).
    - `/api/resumes/:id` `PATCH`: e.g., 120 requests / minute per user (allows frequent autosave without abuse).
- **Account & Data Deletion (Privacy Requirement):**
  - Account settings must provide an explicit "Delete Account" flow requiring re-authentication/confirmation that cascades deletion of `users`, `resumes`, `resume_versions`, `tailoring_sessions`, `ai_recommendations`, and any stored files, plus deletes the Supabase Auth user.

---

## 4. Database Schema & Data Modeling (PostgreSQL / Supabase)

### 4.1 Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ RESUMES : owns
    USERS ||--o{ TAILORING_SESSIONS : initiates
    RESUMES ||--o{ RESUMES : "parent_resume_id (master -> tailored)"
    RESUMES ||--o{ RESUME_VERSIONS : snapshots
    RESUMES ||--o{ TAILORING_SESSIONS : "source_resume_id"
    RESUMES ||--o| TAILORING_SESSIONS : "target_resume_id"
    TAILORING_SESSIONS ||--o{ AI_RECOMMENDATIONS : contains

    USERS {
        uuid id PK
        text email UK
        text full_name
        jsonb preferences
        timestamptz created_at
        timestamptz updated_at
    }

    RESUMES {
        uuid id PK
        uuid user_id FK
        text title
        text resume_type "master | tailored | standard"
        uuid parent_resume_id FK "nullable"
        jsonb content_json
        text plain_text
        jsonb document_settings
        boolean is_starred
        integer revision "optimistic locking"
        timestamptz created_at
        timestamptz updated_at
    }

    RESUME_VERSIONS {
        uuid id PK
        uuid resume_id FK
        integer version_number
        jsonb content_snapshot
        text change_description
        timestamptz created_at
    }

    TAILORING_SESSIONS {
        uuid id PK
        uuid user_id FK
        uuid source_resume_id FK
        uuid target_resume_id FK "nullable until applied"
        text job_title
        text company_name
        text job_description
        jsonb analysis_result
        text status "analyzing | ready | applied | failed"
        text error_message
        timestamptz created_at
        timestamptz updated_at
    }

    AI_RECOMMENDATIONS {
        uuid id PK
        uuid tailoring_session_id FK
        text target_section_id
        text target_section_type
        text recommendation_type "rewrite | emphasize | reorder | add | remove | clarify"
        text original_content
        text suggested_content
        text user_edited_content
        text reason
        text related_requirement
        text status "pending | accepted | rejected | edited"
        integer display_order
        timestamptz created_at
        timestamptz updated_at
    }
```

### 4.2 PostgreSQL DDL Specification

```sql
-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Enumerations / Check Constraints
CREATE TYPE resume_type_enum AS ENUM ('master', 'tailored', 'standard');
CREATE TYPE tailoring_status_enum AS ENUM ('analyzing', 'ready', 'applied', 'failed');
CREATE TYPE recommendation_type_enum AS ENUM ('rewrite', 'emphasize', 'reorder', 'add', 'remove', 'clarify');
CREATE TYPE recommendation_status_enum AS ENUM ('pending', 'accepted', 'rejected', 'edited');

-- 1. Users (Mirrors auth.users via trigger)
CREATE TABLE public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT,
    preferences JSONB NOT NULL DEFAULT '{"defaultPaperSize":"letter"}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Resumes
CREATE TABLE public.resumes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Untitled Resume',
    resume_type resume_type_enum NOT NULL DEFAULT 'standard',
    parent_resume_id UUID REFERENCES public.resumes(id) ON DELETE SET NULL,
    content_json JSONB NOT NULL,
    plain_text TEXT NOT NULL DEFAULT '',
    document_settings JSONB NOT NULL DEFAULT '{
      "paperSize": "letter",
      "margins": {"top": 48, "right": 48, "bottom": 48, "left": 48},
      "fontFamily": "Inter",
      "baseFontSize": 10.5,
      "lineHeight": 1.35,
      "templateId": "classic-ats"
    }'::jsonb,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_no_self_parent CHECK (parent_resume_id IS DISTINCT FROM id)
);

-- 3. Resume Versions
CREATE TABLE public.resume_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES public.resumes(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    content_snapshot JSONB NOT NULL,
    document_settings_snapshot JSONB NOT NULL,
    change_description TEXT NOT NULL DEFAULT 'Autosaved snapshot',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (resume_id, version_number)
);

-- 4. Tailoring Sessions
CREATE TABLE public.tailoring_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    source_resume_id UUID REFERENCES public.resumes(id) ON DELETE SET NULL,
    target_resume_id UUID REFERENCES public.resumes(id) ON DELETE SET NULL,
    job_title TEXT NOT NULL,
    company_name TEXT,
    job_description TEXT NOT NULL,
    analysis_result JSONB,
    status tailoring_status_enum NOT NULL DEFAULT 'analyzing',
    error_message TEXT,
    token_usage JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. AI Recommendations
CREATE TABLE public.ai_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tailoring_session_id UUID NOT NULL REFERENCES public.tailoring_sessions(id) ON DELETE CASCADE,
    target_section_id TEXT,
    target_section_type TEXT NOT NULL,
    recommendation_type recommendation_type_enum NOT NULL,
    original_content TEXT NOT NULL DEFAULT '',
    suggested_content TEXT NOT NULL DEFAULT '',
    user_edited_content TEXT,
    reason TEXT NOT NULL,
    related_requirement TEXT NOT NULL,
    status recommendation_status_enum NOT NULL DEFAULT 'pending',
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 4.3 Design Decisions & Indexing

- **Deleting a Master Resume (`ON DELETE SET NULL`):** If a user deletes a master resume after confirming deletion, existing tailored resumes remain accessible (`parent_resume_id` becomes `NULL`, displayed in UI as "Source master resume deleted") rather than silently destroying tailored job applications.
- **Single vs. Multiple Master Resumes:** By default, a user can designate a resume as `master`. To avoid forcing users into confusion if they maintain domain-specific masters (e.g., "Backend Engineer Master" vs "Tech Lead Master"), `resume_type = 'master'` is allowed on one or more resumes, or optionally enforced to one via a UI confirmation ("Replace current Master Resume?"). Technically, the schema allows filtering `WHERE resume_type = 'master'` cleanly without breaking either UX choice; MVP will treat the primary master designation as explicit (`set-master` switches or sets `resume_type = 'master'`, configurable via product rule).
- **Optimistic Concurrency (`revision`):** Every `PATCH /api/resumes/:id` validates `expectedRevision` (incrementing `revision = revision + 1` atomically). Prevents out-of-order autosave requests or multi-tab overwrites from silently clobbering newer edits.
- **Indexes:**
  - `CREATE INDEX idx_resumes_user_updated ON public.resumes (user_id, updated_at DESC);`
  - `CREATE INDEX idx_resumes_user_starred ON public.resumes (user_id, is_starred) WHERE is_starred = TRUE;`
  - `CREATE INDEX idx_resumes_parent ON public.resumes (parent_resume_id) WHERE parent_resume_id IS NOT NULL;`
  - `CREATE INDEX idx_resumes_title_trgm ON public.resumes USING gin (title gin_trgm_ops);` (fast `ILIKE '%query%'` search by document name).
  - `CREATE INDEX idx_tailoring_user_created ON public.tailoring_sessions (user_id, created_at DESC);`
  - `CREATE INDEX idx_recs_session_order ON public.ai_recommendations (tailoring_session_id, display_order ASC);`

### 4.4 Row Level Security (RLS) Policies

```sql
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tailoring_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;

-- Users
CREATE POLICY "users_select_own" ON public.users FOR SELECT USING (auth.uid() = id);
CREATE POLICY "users_update_own" ON public.users FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Resumes
CREATE POLICY "resumes_all_own" ON public.resumes
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Resume Versions (owned via parent resume)
CREATE POLICY "versions_all_own" ON public.resume_versions
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = auth.uid())
  );

-- Tailoring Sessions
CREATE POLICY "tailoring_all_own" ON public.tailoring_sessions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- AI Recommendations (owned via parent tailoring_session)
CREATE POLICY "recommendations_all_own" ON public.ai_recommendations
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.tailoring_sessions ts WHERE ts.id = tailoring_session_id AND ts.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.tailoring_sessions ts WHERE ts.id = tailoring_session_id AND ts.user_id = auth.uid())
  );
```

---

## 5. Document Editor & Schema Architecture (Tiptap / ProseMirror)

### 5.1 Hybrid Editing Model

The PRD requires a Google-Docs-like free-text editor that simultaneously preserves **semantic resume structure** so AI can target, evaluate, reorder, and patch sections reliably without fragile regex scraping.

This is implemented via custom Tiptap `Node` extensions on top of ProseMirror:

1. **`doc` (Root):** Contains an optional `resumeHeader` node followed by one or more `resumeSection` nodes (or fallback top-level blocks for blank documents).
2. **`resumeHeader` (Node):** Contact block (Full Name, Title/Role, Email, Phone, Location, Links) editable inline as structured paragraphs/blocks.
3. **`resumeSection` (Custom Block Node):**
   - **Attributes:**
     - `sectionId`: `string` (UUID v4 generated client-side on creation, preserved across edits and cloning so AI recommendations target exact sections deterministically).
     - `sectionType`: `'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'certifications' | 'custom'`
     - `label`: `string` (e.g., `"Professional Experience"`)
   - **Content:** `heading block+` (a section heading + arbitrary ProseMirror blocks: `paragraph`, `bulletList`, `orderedList`, `experienceEntry`, etc.).
   - **UX Behavior:** Users type, press Enter, paste, and format freely inside sections just like Google Docs. A subtle left-gutter handle/badge indicates the semantic section type and enables drag/move up-down reordering or section insertion (`+ Add Section`).

### 5.2 Supported Tiptap Extensions & Marks

| Toolbar Control | Tiptap Extension | Stored Attribute / Node |
|---|---|---|
| Headings (H1, H2, H3) | `@tiptap/extension-heading` | `level: 1 \| 2 \| 3` |
| Bold / Italic / Underline | `@tiptap/starter-kit`, `@tiptap/extension-underline` | Marks (`bold`, `italic`, `underline`) |
| Font Family | `@tiptap/extension-text-style` + `@tiptap/extension-font-family` | `fontFamily` (curated web-safe & Google fonts: `Inter`, `Georgia`, `Merriweather`, `Roboto`, `Lato`, `JetBrains Mono`) |
| Font Size | Custom `FontSize` mark extending `TextStyle` | `fontSize` (e.g., `9pt`–`24pt`) |
| Text Color | `@tiptap/extension-color` | `color` (hex validated) |
| Alignment | `@tiptap/extension-text-align` | `textAlign: 'left' \| 'center' \| 'right' \| 'justify'` |
| Bullet & Numbered Lists | `BulletList`, `OrderedList`, `ListItem` | Standard ProseMirror list nodes |
| Line Spacing | Custom `LineHeight` paragraph/heading attribute | `lineHeight: '1.15' \| '1.35' \| '1.5' \| '1.75'` |
| Undo / Redo | `@tiptap/extension-history` | Client-side transaction history stack (depth >= 100) |
| Manual Page Break | Custom `PageBreak` atom node (`hr[data-page-break]`) | Renders visual page separator in editor & `break-before: page` in PDF |

### 5.3 Paper Dimensions, Pagination & Visual Canvas

- **Paper Sizes (`document_settings.paperSize`):**
  - `letter`: `8.5in × 11in` (`816px × 1056px` at 96 DPI)
  - `a4`: `210mm × 297mm` (`794px × 1123px` at 96 DPI)
- **Pagination Strategy (MVP):**
  - Render the canvas at exact physical width matching the chosen paper size and margins (`padding` = `document_settings.margins`).
  - Use a lightweight `ResizeObserver` pagination overlay that calculates cumulative content height per page height minus top/bottom margins and draws subtle visual page-break guide lines (e.g., `"Page 1 / Page 2"` dashed dividers) plus honors explicit `PageBreak` nodes.
  - Keep content inside a single contiguous ProseMirror DOM root so native selection, copy/paste across pages, and undo/redo work without Google-Docs-level custom layout engine complexity in MVP.

### 5.4 Autosave, Offline Recovery & Conflict Handling

```mermaid
stateDiagram-v2
    [*] --> Saved
    Saved --> Dirty: Editor onUpdate
    Dirty --> Saving: 1500ms debounce OR 10s maxWait
    Saving --> Saved: 200 OK (revision++)
    Saving --> Retrying: Network / 5xx error
    Retrying --> Saving: Exponential backoff (2s, 4s, 8s)
    Retrying --> SaveError: 3 failures -> Toast + localStorage backup
    Saving --> Conflict: 409 Conflict (stale revision)
    Conflict --> UserResolve: Prompt reload or overwrite
```

- **Local Crash Recovery:** On every editor change, write a lightweight draft snapshot `{ resumeId, revision, contentJson, savedAt }` to `localStorage` (cleared once server `PATCH` confirms persistence). On mount, if a newer local draft exists for `revision`, offer one-click restore.
- **Unload Protection:** Register `beforeunload` warning if `status === 'dirty' || status === 'saving'`, and fire `fetch(..., { keepalive: true })` for small payloads when navigating away.
- **Plain Text Extraction:** Whenever `content_json` updates, generate `plain_text` deterministically on the server (using `@tiptap/core` `generateText` against the shared schema) so search and AI prompts never drift from `content_json`.

---

## 6. AI Tailoring Engine & Integrity Guardrails

### 6.1 End-to-End Tailoring Workflow

1. User opens Master Resume (or selects it in workspace) and clicks **Tailor for a Job**.
2. User inputs `jobTitle` (required), `companyName` (optional), and `jobDescription` (required, min 50 chars, max 25,000 chars) in the contextual right-side panel (or dedicated flow).
3. Client calls `POST /api/tailoring/analyze` with `{ sourceResumeId, jobTitle, companyName, jobDescription }`.
4. Server:
   - Verifies ownership of `sourceResumeId`.
   - Inserts a `tailoring_sessions` row (`status = 'analyzing'`).
   - Serializes the resume into structured section-tagged JSON (`[{ sectionId, sectionType, label, text }]`) so every section has an addressable ID.
   - Invokes OpenAI API using **Structured Outputs** (`response_format: { type: 'json_schema', strict: true }`) validated via **Zod**.
   - Persists `analysis_result` and `ai_recommendations` rows (`status = 'pending'`), updates session `status = 'ready'`, and returns the full session + recommendations.
5. User reviews each recommendation card in the right-side panel:
   - **Accept:** Marks recommendation `accepted` (`PATCH /api/tailoring/:id/recommendations/:recId`).
   - **Edit & Accept:** User modifies `suggested_content` inline; marks recommendation `edited` and saves `user_edited_content`.
   - **Reject:** Marks recommendation `rejected`.
   - **Clarify (special handling):** Prompts the user with a targeted question (e.g., *"The JD requires Kubernetes; do you have hands-on experience you'd like to include?"*). The user can type their real experience into the edit box and accept, or reject if they lack the qualification.
6. User clicks **Generate Tailored Resume** (`POST /api/tailoring/:id/apply`):
   - Server clones `source_resume_id` into a **brand-new** `resumes` row (`resume_type = 'tailored'`, `parent_resume_id = source_resume_id`, default title `"{Master Title} — {Job Title} ({Company})"`).
   - Server applies all `accepted` and `edited` recommendations deterministically onto the cloned `content_json` (rewriting/emphasizing matched text in the target `sectionId`, reordering `resumeSection` nodes if approved, inserting user-confirmed additions, or removing rejected sections/bullets).
   - Server creates initial `resume_versions` snapshot (`version_number = 1`, `change_description = 'Generated from tailoring session'`).
   - Server marks `tailoring_sessions.status = 'applied'` and links `target_resume_id`.
   - Frontend navigates to `/editor/{target_resume_id}` where the user can inspect, further edit, undo, or export to PDF. **The master resume is untouched.**

### 6.2 Structured Output Schemas (Zod / OpenAI)

```typescript
import { z } from "zod";

export const JobAnalysisSchema = z.object({
  extractedTitle: z.string(),
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  requiredExperienceYears: z.string().nullable(),
  educationRequirements: z.array(z.string()),
  keyResponsibilities: z.array(z.string()),
  importantKeywords: z.array(z.string()),
  qualifications: z.array(z.string()),
});

export const RecommendationItemSchema = z.object({
  targetSectionId: z.string().nullable(),
  targetSectionType: z.enum([
    "summary",
    "experience",
    "education",
    "skills",
    "projects",
    "certifications",
    "custom",
  ]),
  recommendationType: z.enum([
    "rewrite",
    "emphasize",
    "reorder",
    "add",
    "remove",
    "clarify",
  ]),
  originalContent: z.string(),
  suggestedContent: z.string(),
  reason: z.string(),
  relatedRequirement: z.string(),
  evidenceInResume: z.string().nullable(),
});

export const TailoringAnalysisResponseSchema = z.object({
  jobAnalysis: JobAnalysisSchema,
  resumeAlignmentSummary: z.object({
    matchedStrengths: z.array(z.string()),
    gapsOrUnclearAreas: z.array(z.string()),
    estimatedRelevanceScore: z.number().int().min(0).max(100),
    scoreDisclaimer: z.string(),
  }),
  recommendations: z.array(RecommendationItemSchema).min(1).max(25),
});
```

### 6.3 AI Integrity & Anti-Fabrication Controls

1. **System Prompt Constraints:**
   - Explicitly instruct the model: *"You are an evidence-grounded resume advisor. Never invent employers, job titles, dates, degrees, certifications, metrics, or skills not present in the provided resume JSON. If a job requirement has no supporting evidence in the resume, either omit it from rewrites or emit a `clarify` recommendation asking the user whether they possess that experience."*
2. **Post-Generation Validation Guards (Deterministic Server Checks):**
   - **Date Integrity Check:** Extract year/date patterns (`\b(19|20)\d{2}\b`, `Present`) from `originalContent` and `suggestedContent`. If a `rewrite` alters employment dates or introduces new year tokens not present in `originalContent`, flag or reject the suggestion before returning it (unless `recommendationType === 'clarify'`).
   - **Section Existence Check:** Verify every non-null `targetSectionId` exists in the source `content_json`; fall back to matching by `targetSectionType` or degrade gracefully to manual review.
   - **Score Disclaimer Enforcement:** Always attach UI copy stating *"Estimated relevance indicator based on keyword and requirement overlap — not an ATS pass guarantee."*
3. **Failure & Cost Controls:**
   - Wrap OpenAI calls with a 45s timeout and 1 automatic retry on transient `429`/`5xx`.
   - If the AI call fails or fails Zod validation, set `tailoring_sessions.status = 'failed'`, record `error_message` safely, and display a retry action in the UI without touching any resume document.
   - Log `prompt_tokens`, `completion_tokens`, and `model` to `tailoring_sessions.token_usage` for cost observability.

---

## 7. PDF Export Pipeline (Playwright / Chromium)

### 7.1 Rendering Architecture

To satisfy the PRD requirements (*"selectable text"*, *"margins and pagination remain intact"*, *"does not freeze the editor"*):

1. Client triggers `POST /api/resumes/:id/export` (optional `{ paperSize?: 'a4' | 'letter' }`).
2. Server fetches the resume (`content_json`, `document_settings`, `title`) and verifies user ownership.
3. Server converts `content_json` to clean semantic HTML via `@tiptap/html/server` using the **exact same extension definitions** as the client editor.
4. Server wraps the HTML in a self-contained print document template:
   - Embeds local WOFF2 font stylesheets (e.g., `Inter`, `Merriweather`, etc. served from bundled local assets or base64 data URIs so Chromium needs **zero external network calls**).
   - Injects dynamic `@page` CSS matching `document_settings.paperSize` (`A4` or `Letter`) and `document_settings.margins` (`pt`/`px` converted to `mm`/`in`).
   - Sets `break-inside: avoid` on atomic sub-blocks where appropriate (e.g., section headings with `break-after: avoid` so headings are never orphaned at the bottom of a page).
5. Server launches/reuses headless Chromium (`playwright-core`), sets `page.setContent(html, { waitUntil: 'load' })`, awaits `document.fonts.ready`, and runs:
   ```ts
   const pdfBuffer = await page.pdf({
     format: paperSize === "a4" ? "A4" : "Letter",
     printBackground: true,
     preferCSSPageSize: true,
   });
   ```
6. Server returns `200 OK` with:
   - `Content-Type: application/pdf`
   - `Content-Disposition: attachment; filename="<sanitized-title>.pdf"`
   - `Cache-Control: no-store`

### 7.2 Reliability & Security in Chromium

- **Network Isolation:** Intercept all Playwright page requests via `page.route('**/*', ...)` and abort any request whose URL is not `about:blank` or `data:`. This prevents SSRF if any malicious image/link attribute ever enters document attributes.
- **Concurrency & Memory Guard:** Limit concurrent PDF generations per instance (e.g., semaphore of max 2 concurrent pages) and always close `page` / `browserContext` in a `finally` block to prevent memory leaks.

---

## 8. API Contracts

All API endpoints live under `/api/*`, require an authenticated Supabase session cookie (returning `401` if absent), return `application/json` (except PDF binary export), and use a standard error envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR | UNAUTHORIZED | NOT_FOUND | CONFLICT | RATE_LIMITED | AI_PROVIDER_ERROR | INTERNAL_ERROR",
    "message": "Human-readable description",
    "details": {}
  }
}
```

### 8.1 Resume Endpoints

| Endpoint | Method | Request Body / Query | Response (`2xx`) | Notes |
|---|---|---|---|---|
| `/api/resumes` | `GET` | `?search=&type=all\|master\|tailored\|standard&starred=true\|false&sort=updated_desc\|updated_asc\|title_asc` | `200 { resumes: ResumeSummary[] }` | Excludes heavy `content_json` in list view for fast workspace load |
| `/api/resumes` | `POST` | `{ title?, template?: 'blank' \| 'starter', resumeType?: 'master' \| 'standard' }` | `201 { resume: Resume }` | Seeds starter Tiptap JSON with semantic `resumeSection` nodes |
| `/api/resumes/:id` | `GET` | — | `200 { resume: Resume, parentResume?: { id, title } \| null, latestTailoringSession?: TailoringSummary \| null }` | Returns full `content_json` + `revision` |
| `/api/resumes/:id` | `PATCH` | `{ expectedRevision: number, title?, contentJson?, documentSettings?, isStarred?, resumeType? }` | `200 { resume: { id, revision, updatedAt } }` | Returns `409` if `expectedRevision !== current.revision`; recomputes `plain_text` server-side |
| `/api/resumes/:id` | `DELETE` | — | `204 No Content` | Hard-deletes resume; tailored children keep `parent_resume_id = NULL` |
| `/api/resumes/:id/duplicate` | `POST` | `{ title? }` | `201 { resume: Resume }` | Clones as `standard` (or `tailored` preserving `parent_resume_id` if duplicating a tailored doc; never auto-duplicates `master` status) |
| `/api/resumes/:id/versions` | `GET` | — | `200 { versions: VersionSummary[] }` | Lists snapshots ordered by `version_number DESC` |
| `/api/resumes/:id/versions` | `POST` | `{ changeDescription? }` | `201 { version: VersionSummary }` | Creates manual/milestone snapshot (also triggered periodically every N minutes of active editing or pre-restore) |
| `/api/resumes/:id/versions/:versionId/restore` | `POST` | — | `200 { resume: Resume }` | Phase 2 / Should-Have: snapshots current state first, then restores `content_snapshot` |
| `/api/resumes/:id/export` | `POST` | `{ paperSize?: 'a4' \| 'letter' }` | `200 application/pdf` | Streams PDF binary |

### 8.2 AI Tailoring Endpoints

| Endpoint | Method | Request Body | Response (`2xx`) | Notes |
|---|---|---|---|---|
| `/api/tailoring/analyze` | `POST` | `{ sourceResumeId: uuid, jobTitle: string, companyName?: string, jobDescription: string }` | `201 { session: TailoringSession, recommendations: AIRecommendation[] }` | Rejects empty resumes (`plain_text.trim().length < 50`) with `400` |
| `/api/tailoring/:id` | `GET` | — | `200 { session: TailoringSession, recommendations: AIRecommendation[] }` | Retrieves session state & decisions |
| `/api/tailoring/:id/recommendations/:recId` | `PATCH` | `{ status: 'pending' \| 'accepted' \| 'rejected' \| 'edited', userEditedContent?: string }` | `200 { recommendation: AIRecommendation }` | Requires `userEditedContent` when `status === 'edited'` |
| `/api/tailoring/:id/apply` | `POST` | `{ title?: string, recommendationIds?: uuid[] }` | `201 { tailoredResume: Resume }` | Atomically clones `source_resume_id` inside a DB transaction, patches `content_json`, sets `parent_resume_id`, updates session |

---

## 9. Frontend Architecture & UX Specification

### 9.1 Route Map (Next.js App Router)

| Route | Auth | Layout | Purpose |
|---|---|---|---|
| `/` | Public | Marketing | Landing page explaining Master Resume + AI Tailoring + CTA |
| `/login`, `/signup`, `/reset-password` | Public (redirect if signed in) | Auth Card | Email/password & OAuth forms |
| `/dashboard` | Protected | Sidebar Shell | Home: Master resume spotlight card, recent documents, quick "New Resume" / "Tailor Master Resume" CTAs |
| `/resumes` | Protected | Sidebar Shell | My Resumes: filterable tabs (All / Master / Tailored), search input, sort dropdown, document cards/table with parent link badge |
| `/starred` | Protected | Sidebar Shell | Starred resumes quick view |
| `/settings` | Protected | Sidebar Shell | Profile name, default paper size (A4 / Letter), password reset, account deletion |
| `/editor/[id]` | Protected | Full-bleed Editor | Top nav + formatting toolbar + centered document canvas + collapsible right-side AI Tailoring panel |

### 9.2 Visual & Design System Tokens

- **Palette:** Primary Deep Navy `#20334D`, Secondary Soft Blue `#8CAED6`, Canvas Background `#F8FAFC` (app chrome) / `#FFFFFF` (document page), Primary Text `#0F172A` / `#1E293B`, Subtle Borders `#E2E8F0`.
- **Typography:** `Inter` (`next/font/google` or self-hosted WOFF2) for UI; `8px–12px` border radius (`rounded-lg` / `rounded-xl`).
- **Editor Layout:**
  - **Top Bar:** Back to Workspace, inline editable Document Title, Document Type Badge (`Master` / `Tailored from <Master>`), Live Saving Indicator (`Saved` / `Saving...` / `Offline - Retry`), Undo, Redo, `AI Tailor` toggle button, `Export PDF` button.
  - **Formatting Toolbar:** Font Family, Font Size, Bold, Italic, Underline, Text Color, Alignment, Bullet List, Numbered List, Line Spacing, `+ Add Section`, Page Size toggle (`Letter` / `A4`).
  - **Contextual Right-Side AI Panel (default collapsed, width `380px–420px`):**
    - Tab/Step 1: Job Info Form (Job Title, Company, JD textarea) + Privacy notice (*"Your resume text is sent to OpenAI solely to generate tailoring recommendations"*).
    - Tab/Step 2: Analysis Summary (Extracted skills/keywords + matched strengths + missing evidence) + Recommendation Cards showing Section badge, Diff view (Original vs. Suggested), Reason, Related JD Requirement, and `Accept` / `Edit` / `Reject` buttons.
    - Sticky Footer: Selected change count (`X of Y recommendations approved`) + primary `Create Tailored Resume` CTA.

### 9.3 Accessibility & Browser Support

- **Browsers:** Latest 2 stable major versions of Chrome, Edge, Firefox, and Safari.
- **Accessibility:** Keyboard-navigable toolbar (`role="toolbar"`, arrow-key navigation), ARIA labels on icon buttons, `aria-live="polite"` on autosave status and AI analysis completion, focus trapping in confirmation modals (delete resume, apply changes), and WCAG AA contrast (`>= 4.5:1`) for all UI text. Icons + labels accompany all color-coded badges (e.g., Accepted = green checkmark + `"Accepted"`).

---

## 10. Observability, Testing & Verification Plan

### 10.1 Monitoring & Telemetry

- **Sentry:** Client + Server SDK capturing unhandled exceptions, API 5xx errors, Tiptap schema parse failures, and Playwright crashes. **Scrub PII:** Configure `beforeSend` to strip `content_json`, `plain_text`, `job_description`, and email addresses from Sentry breadcrumbs/payloads.
- **PostHog Event Taxonomy (Mapped to PRD KPIs):**
  - `user_signed_up`, `resume_created` (`type`, `from_starter`), `master_resume_designated`
  - `resume_autosave_succeeded`, `resume_autosave_failed`
  - `tailoring_started`, `tailoring_completed` (`recommendation_count`, `latency_ms`), `tailoring_failed`
  - `recommendation_decided` (`type`, `decision`: `accepted|rejected|edited`)
  - `tailored_resume_generated` (`accepted_count`)
  - `pdf_export_succeeded` (`paper_size`, `duration_ms`), `pdf_export_failed`
  - *Privacy rule:* Never send resume text, user names, or job descriptions in PostHog event properties.

### 10.2 Automated Verification Strategy

| Test Layer | Tooling | Coverage & Pass Criteria |
|---|---|---|
| **Unit Tests** | Vitest | Zod schemas, Tiptap JSON section extractor, deterministic patcher (`applyRecommendationsToDoc` never mutates input object), date-fabrication detector, plain-text serializer |
| **Database & RLS Tests** | Supabase local CLI + Vitest / pgTAP | Verify User B cannot `SELECT`, `INSERT`, `UPDATE`, or `DELETE` User A's `resumes`, `resume_versions`, `tailoring_sessions`, or `ai_recommendations`; verify `ON DELETE SET NULL` preserves tailored resumes when master is deleted |
| **API Integration Tests** | Vitest + Next.js Route Handler harness | Auth 401 checks, `409` optimistic concurrency revision conflict on concurrent `PATCH`, rate-limit 429 behavior, mocked OpenAI malformed-response handling |
| **PDF Export Tests** | Playwright + `pdf-parse` | Render sample 1-page and 2-page resumes in A4 & Letter; assert valid PDF magic bytes, non-empty selectable text matching source `plain_text`, and expected page count |
| **AI Quality & Anti-Fabrication Eval** | Eval suite (5+ varied JDs × 3 personas: Sarah, Daniel, Michael) | Verify 0 invented employers/dates/degrees across 15 test runs; verify `clarify` emits when key JD requirements are missing from resume |
| **End-to-End (E2E) Tests** | Playwright Test | Full MVP Critical Path: Register -> Create Master Resume -> Edit & Autosave -> Reload & verify persistence -> Tailor with JD -> Accept/Edit/Reject recommendations -> Generate Tailored Resume -> Verify Master Resume unchanged -> Export PDF |

---

## 11. Phased Engineering Delivery Plan

| Phase | Engineering Milestones | Exit Gate |
|---|---|---|
| **Phase 1: Foundation & Workspace** | Next.js + Tailwind + shadcn/ui setup; Supabase schema + migrations + RLS tests; Auth flows & middleware; `/dashboard`, `/resumes`, `/starred`, `/settings`; Basic CRUD + Master designation | User can sign up, create/rename/duplicate/star/delete resumes, and RLS integration tests pass 100% |
| **Phase 2: Hybrid Editor & PDF Export** | Custom Tiptap `resumeSection` & `resumeHeader` nodes; Formatting toolbar; Starter resume template; Debounced autosave with `revision` optimistic locking & localStorage recovery; Playwright HTML->PDF pipeline (A4/Letter) | Editing persists reliably across reloads (`>= 99%` save reliability in E2E stress), and exported PDFs have selectable text and matching margins |
| **Phase 3: AI Tailoring Engine** | Contextual right-side panel; `/api/tailoring/analyze` with OpenAI Structured Outputs + Zod + date-guard; Per-recommendation Accept/Edit/Reject/Clarify state persistence; Atomic `/api/tailoring/:id/apply` cloning to new `tailored` resume | Full tailoring journey works end-to-end; Master Resume remains byte-for-byte identical after tailoring; AI eval suite passes zero-fabrication checks |
| **Phase 4: Hardening & Launch** | Rate limiting; Sentry + PostHog (PII-scrubbed); Cross-browser E2E matrix (Chrome, Firefox, Safari/WebKit); Security & accessibility audit; Production deployment on Vercel | All MVP Acceptance Criteria in Source PRD Section 20 verified passing in staging & production |
