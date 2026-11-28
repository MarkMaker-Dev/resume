import { z } from "zod";

export const DocumentMarginsSchema = z.object({
  top: z.number().min(16).max(96),
  right: z.number().min(16).max(96),
  bottom: z.number().min(16).max(96),
  left: z.number().min(16).max(96),
});

export const DocumentSettingsSchema = z.object({
  paperSize: z.enum(["letter", "a4"]),
  margins: DocumentMarginsSchema,
  fontFamily: z.string().min(1).max(80),
  baseFontSize: z.number().min(8).max(16),
  lineHeight: z.number().min(1).max(2.5),
  templateId: z.string().min(1).max(50),
});

export const DEFAULT_DOCUMENT_SETTINGS: z.infer<typeof DocumentSettingsSchema> = {
  paperSize: "letter",
  margins: { top: 48, right: 48, bottom: 48, left: 48 },
  fontFamily: "Inter",
  baseFontSize: 10.5,
  lineHeight: 1.35,
  templateId: "classic-ats",
};

export const ProseMirrorNodeSchema: z.ZodType<Record<string, unknown>> = z.lazy(() =>
  z
    .object({
      type: z.string().min(1).max(60),
      attrs: z.record(z.unknown()).optional(),
      content: z.array(ProseMirrorNodeSchema).optional(),
      marks: z
        .array(
          z.object({
            type: z.string().min(1).max(60),
            attrs: z.record(z.unknown()).optional(),
          }),
        )
        .optional(),
      text: z.string().optional(),
    })
    .passthrough(),
);

export const CreateResumeSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  template: z.enum(["blank", "starter"]).default("starter"),
  resumeType: z.enum(["master", "standard"]).default("standard"),
  paperSize: z.enum(["letter", "a4"]).optional(),
});

export const UpdateResumeSchema = z
  .object({
    expectedRevision: z.number().int().min(1).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    contentJson: ProseMirrorNodeSchema.optional(),
    documentSettings: DocumentSettingsSchema.optional(),
    isStarred: z.boolean().optional(),
    resumeType: z.enum(["master", "tailored", "standard"]).optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.contentJson !== undefined ||
      data.documentSettings !== undefined ||
      data.isStarred !== undefined ||
      data.resumeType !== undefined,
    { message: "At least one updatable field is required." },
  );

export const DuplicateResumeSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

export const ExportPdfSchema = z.object({
  paperSize: z.enum(["letter", "a4"]).optional(),
});

export const CreateVersionSchema = z.object({
  changeDescription: z.string().trim().min(1).max(200).optional(),
});
