import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { UpdateRecommendationDecisionSchema } from "@/lib/validation/tailoring";

type RouteContext = {
  params: Promise<{ id: string; recId: string }>;
};

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { id, recId } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = UpdateRecommendationDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid recommendation decision.",
      parsed.error.flatten(),
    );
  }

  // Verify session ownership
  const { data: session } = await supabase
    .from("tailoring_sessions")
    .select("id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!session) {
    return apiError(404, "NOT_FOUND", "Tailoring session not found.");
  }

  const updates: Record<string, unknown> = {
    status: parsed.data.status,
  };
  if (parsed.data.userEditedContent !== undefined) {
    updates.user_edited_content = parsed.data.userEditedContent;
  }

  const { data: updated, error } = await supabase
    .from("ai_recommendations")
    .update(updates)
    .eq("id", recId)
    .eq("tailoring_session_id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to update recommendation.", error.message);
  }
  if (!updated) {
    return apiError(404, "NOT_FOUND", "Recommendation not found.");
  }

  return NextResponse.json({ recommendation: updated });
}
