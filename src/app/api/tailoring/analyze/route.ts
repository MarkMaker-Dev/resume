import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { StartTailoringSchema } from "@/lib/validation/tailoring";
import { analyzeResumeForJob } from "@/lib/ai/tailoring-service";
import { extractSectionsForAI } from "@/lib/tiptap/starter-resume";
import type { ProseMirrorNode } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON request body.");
  }

  const parsed = StartTailoringSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid tailoring request.",
      parsed.error.flatten(),
    );
  }

  const { sourceResumeId, jobTitle, companyName, jobDescription } = parsed.data;

  const { data: sourceResume, error: resumeErr } = await supabase
    .from("resumes")
    .select("id, title, content_json, plain_text")
    .eq("id", sourceResumeId)
    .eq("user_id", user.id)
    .single();

  if (resumeErr || !sourceResume) {
    return apiError(404, "NOT_FOUND", "Source resume not found.");
  }

  if (!sourceResume.plain_text || sourceResume.plain_text.trim().length < 50) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Please add more content to your resume before starting AI tailoring.",
    );
  }

  // Create session in analyzing state
  const { data: session, error: sessionErr } = await supabase
    .from("tailoring_sessions")
    .insert({
      user_id: user.id,
      source_resume_id: sourceResume.id,
      job_title: jobTitle,
      company_name: companyName ?? null,
      job_description: jobDescription,
      status: "analyzing",
    })
    .select("*")
    .single();

  if (sessionErr || !session) {
    return apiError(500, "INTERNAL_ERROR", "Failed to initialize tailoring session.");
  }

  try {
    const sections = extractSectionsForAI(
      sourceResume.content_json as ProseMirrorNode,
    );

    const { analysis, tokenUsage } = await analyzeResumeForJob({
      jobTitle,
      companyName,
      jobDescription,
      sections,
      plainText: sourceResume.plain_text,
    });

    const recommendationRows = analysis.recommendations.map((rec, index) => ({
      tailoring_session_id: session.id,
      target_section_id: rec.targetSectionId,
      target_section_type: rec.targetSectionType,
      recommendation_type: rec.recommendationType,
      original_content: rec.originalContent,
      suggested_content: rec.suggestedContent,
      reason: rec.reason,
      related_requirement: rec.relatedRequirement,
      status: "pending" as const,
      display_order: index,
    }));

    const { data: insertedRecs, error: recsErr } = await supabase
      .from("ai_recommendations")
      .insert(recommendationRows)
      .select("*")
      .order("display_order", { ascending: true });

    if (recsErr) {
      throw new Error(recsErr.message);
    }

    const { data: updatedSession, error: updateErr } = await supabase
      .from("tailoring_sessions")
      .update({
        status: "ready",
        analysis_result: {
          jobAnalysis: analysis.jobAnalysis,
          resumeAlignmentSummary: analysis.resumeAlignmentSummary,
        },
        token_usage: tokenUsage,
      })
      .eq("id", session.id)
      .select("*")
      .single();

    if (updateErr) {
      throw new Error(updateErr.message);
    }

    return NextResponse.json(
      {
        session: updatedSession,
        recommendations: insertedRecs ?? [],
      },
      { status: 201 },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "AI analysis failed.";

    await supabase
      .from("tailoring_sessions")
      .update({
        status: "failed",
        error_message: message,
      })
      .eq("id", session.id);

    return apiError(502, "AI_PROVIDER_ERROR", message);
  }
}
