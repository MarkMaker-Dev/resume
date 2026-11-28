import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { ApplyTailoringSchema } from "@/lib/validation/tailoring";
import { applyRecommendationsToDocument } from "@/lib/tiptap/apply-recommendations";
import { extractPlainTextFromContent } from "@/lib/tiptap/starter-resume";
import type { AIRecommendationRecord, ProseMirrorNode } from "@/types/database";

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

  const parsed = ApplyTailoringSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Invalid apply payload.", parsed.error.flatten());
  }

  const { data: session, error: sessionErr } = await supabase
    .from("tailoring_sessions")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (sessionErr || !session) {
    return apiError(404, "NOT_FOUND", "Tailoring session not found.");
  }

  if (!session.source_resume_id) {
    return apiError(400, "VALIDATION_ERROR", "Source master resume no longer exists.");
  }

  const { data: sourceResume, error: sourceErr } = await supabase
    .from("resumes")
    .select("*")
    .eq("id", session.source_resume_id)
    .eq("user_id", user.id)
    .single();

  if (sourceErr || !sourceResume) {
    return apiError(404, "NOT_FOUND", "Source resume not found.");
  }

  const { data: recommendations, error: recsErr } = await supabase
    .from("ai_recommendations")
    .select("*")
    .eq("tailoring_session_id", id)
    .order("display_order", { ascending: true });

  if (recsErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load recommendations.");
  }

  const allRecs = (recommendations ?? []) as AIRecommendationRecord[];
  const selectedRecs = parsed.data.recommendationIds
    ? allRecs.filter((r) => parsed.data.recommendationIds!.includes(r.id))
    : allRecs;

  // Immutable patch: clones sourceResume.content_json; never modifies sourceResume
  const { patchedDoc, appliedCount } = applyRecommendationsToDocument(
    sourceResume.content_json as ProseMirrorNode,
    selectedRecs,
  );
  const plainText = extractPlainTextFromContent(patchedDoc);

  const companySuffix = session.company_name ? ` (${session.company_name})` : "";
  const defaultTitle = `${sourceResume.title} — ${session.job_title}${companySuffix}`.slice(
    0,
    200,
  );

  // Create a brand-new Tailored Resume linked to sourceResume.id
  const { data: tailoredResume, error: insertErr } = await supabase
    .from("resumes")
    .insert({
      user_id: user.id,
      title: parsed.data.title ?? defaultTitle,
      resume_type: "tailored",
      parent_resume_id: sourceResume.id,
      content_json: patchedDoc,
      plain_text: plainText,
      document_settings: sourceResume.document_settings,
      is_starred: false,
    })
    .select("*")
    .single();

  if (insertErr || !tailoredResume) {
    return apiError(
      500,
      "INTERNAL_ERROR",
      "Failed to generate tailored resume.",
      insertErr?.message,
    );
  }

  // Record initial version snapshot for the new tailored resume
  await supabase.from("resume_versions").insert({
    resume_id: tailoredResume.id,
    version_number: 1,
    content_snapshot: patchedDoc,
    document_settings_snapshot: sourceResume.document_settings,
    change_description: `Generated from tailoring session (${appliedCount} changes applied)`,
  });

  await supabase
    .from("tailoring_sessions")
    .update({
      status: "applied",
      target_resume_id: tailoredResume.id,
    })
    .eq("id", id);

  return NextResponse.json({ tailoredResume, appliedCount }, { status: 201 });
}
