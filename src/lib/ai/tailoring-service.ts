import { GoogleGenAI, Type, type Schema } from "@google/genai";
import {
  TailoringAnalysisResponseSchema,
  type TailoringAnalysisResponse,
} from "@/lib/validation/tailoring";
import { hasUnverifiedDateChange } from "@/lib/tiptap/apply-recommendations";
import type { ExtractedResumeSection } from "@/lib/tiptap/starter-resume";

const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

const SYSTEM_PROMPT = `You are an evidence-grounded career advisor inside Resume Studio.
Your job is to compare a candidate's Master Resume sections against a target Job Description and produce structured, actionable recommendations.

STRICT INTEGRITY RULES:
1. NEVER invent employers, job titles, employment dates, degrees, certifications, metrics, or skills that do not appear in the provided resume.
2. NEVER change employment dates or add unverified years/durations.
3. If the job requires a skill or qualification that has NO supporting evidence in the resume, DO NOT fabricate it in a rewrite; instead emit a "clarify" recommendation asking the user if they have that experience.
4. For every recommendation, cite the exact targetSectionId (from the provided resume sections) and targetSectionType, quote originalContent accurately, provide concrete suggestedContent, explain why it helps, and map it to a specific job requirement.
5. Keep estimatedRelevanceScore conservative and include a clear scoreDisclaimer stating it is an informational indicator only and not an ATS guarantee.`;

const TAILORING_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    jobAnalysis: {
      type: Type.OBJECT,
      properties: {
        extractedTitle: { type: Type.STRING },
        requiredSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
        preferredSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
        requiredExperienceYears: { type: Type.STRING, nullable: true },
        educationRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
        keyResponsibilities: { type: Type.ARRAY, items: { type: Type.STRING } },
        importantKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
        qualifications: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        "extractedTitle",
        "requiredSkills",
        "preferredSkills",
        "requiredExperienceYears",
        "educationRequirements",
        "keyResponsibilities",
        "importantKeywords",
        "qualifications",
      ],
    },
    resumeAlignmentSummary: {
      type: Type.OBJECT,
      properties: {
        matchedStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
        gapsOrUnclearAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
        estimatedRelevanceScore: { type: Type.INTEGER },
        scoreDisclaimer: { type: Type.STRING },
      },
      required: [
        "matchedStrengths",
        "gapsOrUnclearAreas",
        "estimatedRelevanceScore",
        "scoreDisclaimer",
      ],
    },
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          targetSectionId: { type: Type.STRING, nullable: true },
          targetSectionType: {
            type: Type.STRING,
            enum: [
              "summary",
              "experience",
              "education",
              "skills",
              "projects",
              "certifications",
              "custom",
            ],
          },
          recommendationType: {
            type: Type.STRING,
            enum: ["rewrite", "emphasize", "reorder", "add", "remove", "clarify"],
          },
          originalContent: { type: Type.STRING },
          suggestedContent: { type: Type.STRING },
          reason: { type: Type.STRING },
          relatedRequirement: { type: Type.STRING },
          evidenceInResume: { type: Type.STRING, nullable: true },
        },
        required: [
          "targetSectionId",
          "targetSectionType",
          "recommendationType",
          "originalContent",
          "suggestedContent",
          "reason",
          "relatedRequirement",
          "evidenceInResume",
        ],
      },
    },
  },
  required: ["jobAnalysis", "resumeAlignmentSummary", "recommendations"],
};

export interface AnalyzeResumeInput {
  jobTitle: string;
  companyName?: string;
  jobDescription: string;
  sections: ExtractedResumeSection[];
  plainText: string;
}

export interface AnalyzeResumeResult {
  analysis: TailoringAnalysisResponse;
  tokenUsage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    model: string;
  };
}

export async function analyzeResumeForJob(
  input: AnalyzeResumeInput,
): Promise<AnalyzeResumeResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }

  const model = process.env.GEMINI_TAILORING_MODEL || DEFAULT_GEMINI_MODEL;
  const ai = new GoogleGenAI({ apiKey });

  const userPrompt = JSON.stringify(
    {
      targetJob: {
        jobTitle: input.jobTitle,
        companyName: input.companyName || null,
        jobDescription: input.jobDescription.slice(0, 20000),
      },
      resumeSections: input.sections,
      fullResumePlainText: input.plainText.slice(0, 20000),
    },
    null,
    2,
  );

  const response = await ai.models.generateContent({
    model,
    contents: userPrompt,
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: TAILORING_RESPONSE_SCHEMA,
    },
  });

  if (!response.text) {
    throw new Error("Gemini returned an empty tailoring response.");
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(response.text);
  } catch {
    throw new Error("Gemini returned invalid JSON for tailoring analysis.");
  }

  const validated = TailoringAnalysisResponseSchema.parse(rawJson);

  // Deterministic anti-fabrication date guard
  const safeRecommendations = validated.recommendations.map((rec) => {
    if (
      hasUnverifiedDateChange(
        rec.originalContent,
        rec.suggestedContent,
        rec.recommendationType,
      )
    ) {
      return {
        ...rec,
        recommendationType: "clarify" as const,
        suggestedContent: rec.originalContent,
        reason: `${rec.reason} (Flagged for user verification: employment dates must be confirmed manually.)`,
      };
    }
    return rec;
  });

  return {
    analysis: {
      ...validated,
      recommendations: safeRecommendations,
    },
    tokenUsage: {
      promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
      completionTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      totalTokens: response.usageMetadata?.totalTokenCount ?? 0,
      model,
    },
  };
}
