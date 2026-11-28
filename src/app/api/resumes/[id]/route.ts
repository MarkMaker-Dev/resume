import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { UpdateResumeSchema } from "@/lib/validation/resume";
import { extractPlainTextFromContent } from "@/lib/tiptap/starter-resume";
import type { ProseMirrorNode } from "@/types/database";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;

  const { data: resume, error } = await supabase
    .from("resumes")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (error || !resume) {
    return apiError(404, "NOT_FOUND", "Resume not found.");
  }

  let parentResume: { id: string; title: string } | null = null;
  if (resume.parent_resume_id) {
    const { data: parent } = await supabase
      .from("resumes")
      .select("id, title")
      .eq("id", resume.parent_resume_id)
      .eq("user_id", user.id)
      .maybeSingle();
    parentResume = parent ?? null;
  }

  return NextResponse.json({ resume, parentResume });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON request body.");
  }

  const parsed = UpdateResumeSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid resume update payload.",
      parsed.error.flatten(),
    );
  }

  const {
    expectedRevision,
    title,
    contentJson,
    documentSettings,
    isStarred,
    resumeType,
  } = parsed.data;

  // Fetch current row for ownership & revision check
  const { data: current, error: fetchError } = await supabase
    .from("resumes")
    .select("id, revision")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (fetchError || !current) {
    return apiError(404, "NOT_FOUND", "Resume not found.");
  }

  if (expectedRevision !== undefined && expectedRevision !== current.revision) {
    return apiError(
      409,
      "CONFLICT",
      "Document has been modified elsewhere. Please reload before saving.",
      { serverRevision: current.revision },
    );
  }

  const updates: Record<string, unknown> = {
    revision: current.revision + 1,
  };
  if (title !== undefined) updates.title = title;
  if (documentSettings !== undefined) updates.document_settings = documentSettings;
  if (isStarred !== undefined) updates.is_starred = isStarred;
  if (resumeType !== undefined) updates.resume_type = resumeType;
  if (contentJson !== undefined) {
    updates.content_json = contentJson;
    updates.plain_text = extractPlainTextFromContent(
      contentJson as unknown as ProseMirrorNode,
    );
  }

  let updateQuery = supabase
    .from("resumes")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id);

  if (expectedRevision !== undefined) {
    updateQuery = updateQuery.eq("revision", expectedRevision);
  }

  const { data: updated, error: updateError } = await updateQuery
    .select("id, title, resume_type, is_starred, revision, updated_at")
    .maybeSingle();

  if (updateError) {
    return apiError(500, "INTERNAL_ERROR", "Failed to save resume.", updateError.message);
  }
  if (!updated) {
    return apiError(
      409,
      "CONFLICT",
      "Concurrent modification detected while saving.",
    );
  }

  return NextResponse.json({ resume: updated });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;

  const { data, error } = await supabase
    .from("resumes")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to delete resume.", error.message);
  }
  if (!data) {
    return apiError(404, "NOT_FOUND", "Resume not found.");
  }

  return new NextResponse(null, { status: 204 });
}
