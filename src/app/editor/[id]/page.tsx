import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ResumeEditorClient } from "@/components/editor/resume-editor-client";
import { DEFAULT_DOCUMENT_SETTINGS } from "@/lib/validation/resume";
import type { DocumentSettings, ResumeRecord } from "@/types/database";

export default async function EditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tailor?: string }>;
}) {
  const { id } = await params;
  const { tailor } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=/editor/${id}`);
  }

  const { data: resume, error } = await supabase
    .from("resumes")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (error || !resume) {
    notFound();
  }

  let parentTitle: string | null = null;
  if (resume.parent_resume_id) {
    const { data: parent } = await supabase
      .from("resumes")
      .select("title")
      .eq("id", resume.parent_resume_id)
      .eq("user_id", user.id)
      .maybeSingle();
    parentTitle = parent?.title ?? null;
  }

  const typedResume: ResumeRecord = {
    ...(resume as ResumeRecord),
    document_settings: {
      ...DEFAULT_DOCUMENT_SETTINGS,
      ...((resume.document_settings as Partial<DocumentSettings>) ?? {}),
    },
  };

  return (
    <ResumeEditorClient
      initialResume={typedResume}
      parentTitle={parentTitle}
      openTailorInitially={tailor === "1"}
    />
  );
}
