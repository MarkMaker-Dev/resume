import { describe, expect, it } from "vitest";
import {
  applyRecommendationsToDocument,
  hasUnverifiedDateChange,
} from "@/lib/tiptap/apply-recommendations";
import {
  createStarterResumeDocument,
  extractSectionsForAI,
} from "@/lib/tiptap/starter-resume";
import type { AIRecommendationRecord } from "@/types/database";

describe("AI Tailoring Guardrails & Immutable Patcher", () => {
  it("flags unverified year changes in rewrite recommendations", () => {
    expect(
      hasUnverifiedDateChange(
        "Software Engineer at Acme (2022 - Present)",
        "Software Engineer at Acme (2020 - Present)",
        "rewrite",
      ),
    ).toBe(true);

    expect(
      hasUnverifiedDateChange(
        "Software Engineer at Acme (2022 - Present)",
        "Senior Software Engineer at Acme (2022 - Present)",
        "rewrite",
      ),
    ).toBe(false);
  });

  it("clones source document without mutating master resume when applying recommendations", () => {
    const masterDoc = createStarterResumeDocument();
    const snapshotBefore = JSON.stringify(masterDoc);

    const sections = extractSectionsForAI(masterDoc);
    const summarySection = sections.find((s) => s.sectionType === "summary");
    expect(summarySection).toBeDefined();

    const recs: AIRecommendationRecord[] = [
      {
        id: "rec-1",
        tailoring_session_id: "sess-1",
        target_section_id: summarySection?.sectionId ?? null,
        target_section_type: "summary",
        recommendation_type: "rewrite",
        original_content:
          "Results-oriented Software Engineer with 5+ years of experience building scalable web applications, collaborating with cross-functional product teams, and improving system reliability.",
        suggested_content:
          "Staff-track Full-Stack Engineer with 5+ years delivering resilient Next.js & PostgreSQL platforms.",
        user_edited_content: null,
        reason: "Highlights target stack",
        related_requirement: "Next.js & PostgreSQL experience",
        status: "accepted",
        display_order: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    const { patchedDoc, appliedCount } = applyRecommendationsToDocument(
      masterDoc,
      recs,
    );

    expect(appliedCount).toBe(1);
    expect(JSON.stringify(masterDoc)).toBe(snapshotBefore);
    expect(JSON.stringify(patchedDoc)).toContain("Staff-track Full-Stack Engineer");
    expect(JSON.stringify(masterDoc)).not.toContain(
      "Staff-track Full-Stack Engineer",
    );
  });
});
