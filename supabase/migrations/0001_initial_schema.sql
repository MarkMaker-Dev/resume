-- Resume Studio: Initial PostgreSQL Schema & Row Level Security
-- Target: Supabase PostgreSQL
-- Run this ENTIRE script from top to bottom in the Supabase SQL Editor.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enumerations
DO $$ BEGIN
    CREATE TYPE public.resume_type_enum AS ENUM ('master', 'tailored', 'standard');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.tailoring_status_enum AS ENUM ('analyzing', 'ready', 'applied', 'failed');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.recommendation_type_enum AS ENUM ('rewrite', 'emphasize', 'reorder', 'add', 'remove', 'clarify');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.recommendation_status_enum AS ENUM ('pending', 'accepted', 'rejected', 'edited');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Users table (synced with auth.users)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT,
    preferences JSONB NOT NULL DEFAULT '{"defaultPaperSize":"letter"}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision public.users on auth.users sign-up
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.users (id, email, full_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data->>'full_name', '')
    )
    ON CONFLICT (id) DO UPDATE
        SET email = EXCLUDED.email,
            full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.users.full_name);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 2. Resumes
CREATE TABLE IF NOT EXISTS public.resumes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Untitled Resume',
    resume_type public.resume_type_enum NOT NULL DEFAULT 'standard',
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

DROP TRIGGER IF EXISTS trg_resumes_updated_at ON public.resumes;
CREATE TRIGGER trg_resumes_updated_at
    BEFORE UPDATE ON public.resumes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_resumes_user_updated ON public.resumes (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_resumes_user_starred ON public.resumes (user_id, is_starred) WHERE is_starred = TRUE;
CREATE INDEX IF NOT EXISTS idx_resumes_parent ON public.resumes (parent_resume_id) WHERE parent_resume_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_resumes_user_title ON public.resumes (user_id, title);

-- 3. Resume Versions
CREATE TABLE IF NOT EXISTS public.resume_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES public.resumes(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    content_snapshot JSONB NOT NULL,
    document_settings_snapshot JSONB NOT NULL,
    change_description TEXT NOT NULL DEFAULT 'Autosaved snapshot',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (resume_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_versions_resume_num ON public.resume_versions (resume_id, version_number DESC);

-- 4. Tailoring Sessions
CREATE TABLE IF NOT EXISTS public.tailoring_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    source_resume_id UUID REFERENCES public.resumes(id) ON DELETE SET NULL,
    target_resume_id UUID REFERENCES public.resumes(id) ON DELETE SET NULL,
    job_title TEXT NOT NULL,
    company_name TEXT,
    job_description TEXT NOT NULL,
    analysis_result JSONB,
    status public.tailoring_status_enum NOT NULL DEFAULT 'analyzing',
    error_message TEXT,
    token_usage JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_tailoring_updated_at ON public.tailoring_sessions;
CREATE TRIGGER trg_tailoring_updated_at
    BEFORE UPDATE ON public.tailoring_sessions
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_tailoring_user_created ON public.tailoring_sessions (user_id, created_at DESC);

-- 5. AI Recommendations
CREATE TABLE IF NOT EXISTS public.ai_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tailoring_session_id UUID NOT NULL REFERENCES public.tailoring_sessions(id) ON DELETE CASCADE,
    target_section_id TEXT,
    target_section_type TEXT NOT NULL,
    recommendation_type public.recommendation_type_enum NOT NULL,
    original_content TEXT NOT NULL DEFAULT '',
    suggested_content TEXT NOT NULL DEFAULT '',
    user_edited_content TEXT,
    reason TEXT NOT NULL,
    related_requirement TEXT NOT NULL,
    status public.recommendation_status_enum NOT NULL DEFAULT 'pending',
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_recommendations_updated_at ON public.ai_recommendations;
CREATE TRIGGER trg_recommendations_updated_at
    BEFORE UPDATE ON public.ai_recommendations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_recs_session_order ON public.ai_recommendations (tailoring_session_id, display_order ASC);

-- Row Level Security (RLS)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tailoring_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own" ON public.users
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
    FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "resumes_all_own" ON public.resumes;
CREATE POLICY "resumes_all_own" ON public.resumes
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "versions_all_own" ON public.resume_versions;
CREATE POLICY "versions_all_own" ON public.resume_versions
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = auth.uid())
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = resume_id AND r.user_id = auth.uid())
    );

DROP POLICY IF EXISTS "tailoring_all_own" ON public.tailoring_sessions;
CREATE POLICY "tailoring_all_own" ON public.tailoring_sessions
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "recommendations_all_own" ON public.ai_recommendations;
CREATE POLICY "recommendations_all_own" ON public.ai_recommendations
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.tailoring_sessions ts WHERE ts.id = tailoring_session_id AND ts.user_id = auth.uid())
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.tailoring_sessions ts WHERE ts.id = tailoring_session_id AND ts.user_id = auth.uid())
    );

COMMIT;
