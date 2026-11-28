import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import {
  CreateResumeSchema,
  DEFAULT_DOCUMENT_SETTINGS,
} from "@/lib/validation/resume";
import {
  createBlankResumeDocument,
  createStarterResumeDocument,
  extractPlainTextFromContent,
} from "@/lib/tiptap/starter-resume";
import type { ProseMirrorNode } from "@/types/database";

export async function GET(request: NextRequest) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() ?? "";
  const typeFilter = searchParams.get("type") ?? "all";
  const starred = searchParams.get("starred");
  const sort = searchParams.get("sort") ?? "updated_desc";

  let query = supabase
    .from("resumes")
    .select(
      "id, title, resume_type, parent_resume_id, is_starred, revision, created_at, updated_at",
    )
    .eq("user_id", user.id);

  if (typeFilter === "master" || typeFilter === "tailored" || typeFilter === "standard") {
    query = query.eq("resume_type", typeFilter);
  }
  if (starred === "true") {
    query = query.eq("is_starred", true);
  }
  if (search.length > 0) {
    query = query.ilike("title", `%${search}%`);
  }

  if (sort === "updated_asc") {
    query = query.order("updated_at", { ascending: true });
  } else if (sort === "title_asc") {
    query = query.order("title", { ascending: true });
  } else {
    query = query.order("updated_at", { ascending: false });
  }

  const { data, error } = await query;
  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load resumes.", error.message);
  }

  // Map parent master resume titles for tailored resumes
  const titleById = new Map((data ?? []).map((r) => [r.id, r.title]));
  const resumes = (data ?? []).map((r) => ({
    ...r,
    parent_title: r.parent_resume_id ? (titleById.get(r.parent_resume_id) ?? null) : null,
  }));

  return NextResponse.json({ resumes });
}

export async function POST(request: NextRequest) {
  const { user, supabase, errorResponse } = await requireAuthenticatedUser();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON request body.");
  }

  const parsed = CreateResumeSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid resume creation payload.",
      parsed.error.flatten(),
    );
  }

  const { title, template, resumeType, paperSize } = parsed.data;
  const contentJson: ProseMirrorNode =
    template === "blank"
      ? createBlankResumeDocument()
      : createStarterResumeDocument();
  const plainText = extractPlainTextFromContent(contentJson);

  const documentSettings = {
    ...DEFAULT_DOCUMENT_SETTINGS,
    ...(paperSize ? { paperSize } : {}),
  };

  const defaultTitle =
    title ?? (resumeType === "master" ? "Master Resume" : "Untitled Resume");

  const { data, error } = await supabase
    .from("resumes")
    .insert({
      user_id: user.id,
      title: defaultTitle,
      resume_type: resumeType,
      content_json: contentJson,
      plain_text: plainText,
      document_settings: documentSettings,
    })
    .select("*")
    .single();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to create resume.", error.message);
  }

  return NextResponse.json({ resume: data }, { status: 201 });
}
