import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { DuplicateResumeSchema } from "@/lib/validation/resume";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;

  let body: unknown = {};
  try {
    const raw = await request.text();
    if (raw) body = JSON.parse(raw);
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = DuplicateResumeSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Invalid duplicate request.", parsed.error.flatten());
  }

  const { data: source, error: fetchError } = await supabase
    .from("resumes")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (fetchError || !source) {
    return apiError(404, "NOT_FOUND", "Source resume not found.");
  }

  const copyType = source.resume_type === "tailored" ? "tailored" : "standard";

  const { data: duplicated, error: insertError } = await supabase
    .from("resumes")
    .insert({
      user_id: user.id,
      title: parsed.data.title ?? `${source.title} (Copy)`,
      resume_type: copyType,
      parent_resume_id: source.resume_type === "tailored" ? source.parent_resume_id : null,
      content_json: source.content_json,
      plain_text: source.plain_text,
      document_settings: source.document_settings,
      is_starred: false,
    })
    .select("*")
    .single();

  if (insertError) {
    return apiError(500, "INTERNAL_ERROR", "Failed to duplicate resume.", insertError.message);
  }

  return NextResponse.json({ resume: duplicated }, { status: 201 });
}
