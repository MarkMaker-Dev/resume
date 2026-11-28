import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { createServiceRoleClient } from "@/lib/supabase/server";

const UpdateAccountSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  defaultPaperSize: z.enum(["letter", "a4"]).optional(),
});

export async function PATCH(request: NextRequest) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = UpdateAccountSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Invalid settings payload.", parsed.error.flatten());
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.fullName !== undefined) {
    updates.full_name = parsed.data.fullName;
  }
  if (parsed.data.defaultPaperSize !== undefined) {
    updates.preferences = { defaultPaperSize: parsed.data.defaultPaperSize };
  }

  const { data, error } = await supabase
    .from("users")
    .update(updates)
    .eq("id", user.id)
    .select("*")
    .single();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to update account settings.", error.message);
  }

  return NextResponse.json({ user: data });
}

export async function DELETE() {
  const { user, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  try {
    const admin = createServiceRoleClient();
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      return apiError(500, "INTERNAL_ERROR", "Failed to delete user account.", error.message);
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Account deletion failed.";
    return apiError(500, "INTERNAL_ERROR", message);
  }
}
