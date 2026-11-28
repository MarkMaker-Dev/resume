import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { CreateVersionSchema } from "@/lib/validation/resume";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;

  const { data: resume } = await supabase
    .from("resumes")
    .select("id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!resume) {
    return apiError(404, "NOT_FOUND", "Resume not found.");
  }

  const { data: versions, error } = await supabase
    .from("resume_versions")
    .select("id, resume_id, version_number, change_description, created_at")
    .eq("resume_id", id)
    .order("version_number", { ascending: false });

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load version history.", error.message);
  }

  return NextResponse.json({ versions: versions ?? [] });
}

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

  const parsed = CreateVersionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Invalid version payload.", parsed.error.flatten());
  }

  const { data: resume } = await supabase
    .from("resumes")
    .select("id, content_json, document_settings")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!resume) {
    return apiError(404, "NOT_FOUND", "Resume not found.");
  }

  const { data: latest } = await supabase
    .from("resume_versions")
    .select("version_number")
    .eq("resume_id", id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersionNumber = (latest?.version_number ?? 0) + 1;

  const { data: created, error } = await supabase
    .from("resume_versions")
    .insert({
      resume_id: id,
      version_number: nextVersionNumber,
      content_snapshot: resume.content_json,
      document_settings_snapshot: resume.document_settings,
      change_description: parsed.data.changeDescription ?? "Manual snapshot",
    })
    .select("id, resume_id, version_number, change_description, created_at")
    .single();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to create version snapshot.", error.message);
  }

  return NextResponse.json({ version: created }, { status: 201 });
}
