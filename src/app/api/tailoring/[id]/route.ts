import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;

  const { data: session, error } = await supabase
    .from("tailoring_sessions")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (error || !session) {
    return apiError(404, "NOT_FOUND", "Tailoring session not found.");
  }

  const { data: recommendations, error: recsErr } = await supabase
    .from("ai_recommendations")
    .select("*")
    .eq("tailoring_session_id", id)
    .order("display_order", { ascending: true });

  if (recsErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load recommendations.");
  }

  return NextResponse.json({
    session,
    recommendations: recommendations ?? [],
  });
}
