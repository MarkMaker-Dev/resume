import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuthenticatedUser } from "@/lib/api/response";
import { renderResumePdf } from "@/lib/pdf/render-pdf";
import { sanitizeFilename } from "@/lib/utils";
import {
  DEFAULT_DOCUMENT_SETTINGS,
  ExportPdfSchema,
} from "@/lib/validation/resume";
import type { DocumentSettings, ProseMirrorNode } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 60;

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

  const parsed = ExportPdfSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_ERROR", "Invalid export options.", parsed.error.flatten());
  }

  const { data: resume, error } = await supabase
    .from("resumes")
    .select("id, title, content_json, document_settings")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (error || !resume) {
    return apiError(404, "NOT_FOUND", "Resume not found.");
  }

  const settings: DocumentSettings = {
    ...DEFAULT_DOCUMENT_SETTINGS,
    ...(resume.document_settings as Partial<DocumentSettings>),
    ...(parsed.data.paperSize ? { paperSize: parsed.data.paperSize } : {}),
  };

  try {
    const pdfBuffer = await renderResumePdf({
      title: resume.title,
      contentJson: resume.content_json as ProseMirrorNode,
      documentSettings: settings,
    });

    const filename = `${sanitizeFilename(resume.title)}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate PDF.";
    return apiError(500, "INTERNAL_ERROR", message);
  }
}
