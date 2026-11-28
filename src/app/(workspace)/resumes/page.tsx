import { createClient } from "@/lib/supabase/server";
import { ResumeListClient } from "@/components/workspace/resume-list-client";
import type { ResumeSummary } from "@/types/database";

export default async function MyResumesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data } = user
    ? await supabase
        .from("resumes")
        .select(
          "id, title, resume_type, parent_resume_id, is_starred, revision, created_at, updated_at",
        )
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false })
    : { data: [] };

  const list = data ?? [];
  const titleById = new Map(list.map((r) => [r.id, r.title]));
  const resumes: ResumeSummary[] = list.map((r) => ({
    ...r,
    parent_title: r.parent_resume_id ? (titleById.get(r.parent_resume_id) ?? null) : null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#20334D]">My Resumes</h1>
        <p className="mt-1 text-sm text-slate-500">
          Search, organize, duplicate, and manage all master and tailored versions.
        </p>
      </div>

      <ResumeListClient initialResumes={resumes} mode="all" />
    </div>
  );
}
