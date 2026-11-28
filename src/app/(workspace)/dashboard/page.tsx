import { createClient } from "@/lib/supabase/server";
import { ResumeListClient } from "@/components/workspace/resume-list-client";
import type { ResumeSummary } from "@/types/database";

async function loadUserResumes(): Promise<ResumeSummary[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("resumes")
    .select(
      "id, title, resume_type, parent_resume_id, is_starred, revision, created_at, updated_at",
    )
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  const list = data ?? [];
  const titleById = new Map(list.map((r) => [r.id, r.title]));

  return list.map((r) => ({
    ...r,
    parent_title: r.parent_resume_id ? (titleById.get(r.parent_resume_id) ?? null) : null,
  }));
}

export default async function DashboardPage() {
  const resumes = await loadUserResumes();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#20334D]">Workspace</h1>
        <p className="mt-1 text-sm text-slate-500">
          Maintain your Master Resume and jump back into recent documents.
        </p>
      </div>

      <ResumeListClient initialResumes={resumes} mode="dashboard" />
    </div>
  );
}
