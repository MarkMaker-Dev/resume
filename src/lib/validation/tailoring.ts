import { z } from "zod";

export const SectionTypeEnum = z.enum([
  "summary",
  "experience",
  "education",
  "skills",
  "projects",
  "certifications",
  "custom",
]);

export const RecommendationTypeEnum = z.enum([
  "rewrite",
  "emphasize",
  "reorder",
  "add",
  "remove",
  "clarify",
]);

export const RecommendationStatusEnum = z.enum([
  "pending",
  "accepted",
  "rejected",
  "edited",
]);

export const JobAnalysisSchema = z.object({
  extractedTitle: z.string(),
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  requiredExperienceYears: z.string().nullable(),
  educationRequirements: z.array(z.string()),
  keyResponsibilities: z.array(z.string()),
  importantKeywords: z.array(z.string()),
  qualifications: z.array(z.string()),
});

export const RecommendationItemSchema = z.object({
  targetSectionId: z.string().nullable(),
  targetSectionType: SectionTypeEnum,
  recommendationType: RecommendationTypeEnum,
  originalContent: z.string(),
  suggestedContent: z.string(),
  reason: z.string(),
  relatedRequirement: z.string(),
  evidenceInResume: z.string().nullable(),
});

export const TailoringAnalysisResponseSchema = z.object({
  jobAnalysis: JobAnalysisSchema,
  resumeAlignmentSummary: z.object({
    matchedStrengths: z.array(z.string()),
    gapsOrUnclearAreas: z.array(z.string()),
    estimatedRelevanceScore: z.number().int().min(0).max(100),
    scoreDisclaimer: z.string(),
  }),
  recommendations: z.array(RecommendationItemSchema).min(1).max(25),
});

export const StartTailoringSchema = z.object({
  sourceResumeId: z.string().uuid(),
  jobTitle: z.string().trim().min(2).max(160),
  companyName: z.string().trim().max(160).optional(),
  jobDescription: z.string().trim().min(50).max(25000),
});

export const UpdateRecommendationDecisionSchema = z
  .object({
    status: RecommendationStatusEnum,
    userEditedContent: z.string().trim().max(10000).optional(),
  })
  .refine(
    (val) =>
      val.status !== "edited" ||
      (typeof val.userEditedContent === "string" &&
        val.userEditedContent.trim().length > 0),
    {
      message: "userEditedContent is required when status is 'edited'.",
    },
  );

export const ApplyTailoringSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  recommendationIds: z.array(z.string().uuid()).optional(),
});

export type TailoringAnalysisResponse = z.infer<
  typeof TailoringAnalysisResponseSchema
>;
export type RecommendationItem = z.infer<typeof RecommendationItemSchema>;
