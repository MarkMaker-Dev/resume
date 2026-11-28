import { generateText } from "@tiptap/core";
import { createResumeExtensions, type ResumeSectionType } from "./extensions";
import type { ProseMirrorNode } from "@/types/database";

export interface ExtractedResumeSection {
  sectionId: string | null;
  sectionType: ResumeSectionType;
  label: string;
  text: string;
}

export function createBlankResumeDocument(): ProseMirrorNode {
  return {
    type: "doc",
    content: [
      {
        type: "resumeHeader",
        content: [
          {
            type: "heading",
            attrs: { level: 1, textAlign: "center" },
            content: [{ type: "text", text: "Your Full Name" }],
          },
          {
            type: "paragraph",
            attrs: { textAlign: "center" },
            content: [
              {
                type: "text",
                text: "City, Country • email@example.com • (555) 123-4567 • linkedin.com/in/yourname",
              },
            ],
          },
        ],
      },
      {
        type: "resumeSection",
        attrs: {
          sectionId: crypto.randomUUID(),
          sectionType: "summary",
          label: "Professional Summary",
        },
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "PROFESSIONAL SUMMARY" }],
          },
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Write a concise 2–3 sentence summary of your career focus and strengths.",
              },
            ],
          },
        ],
      },
    ],
  };
}

export function createStarterResumeDocument(): ProseMirrorNode {
  return {
    type: "doc",
    content: [
      {
        type: "resumeHeader",
        content: [
          {
            type: "heading",
            attrs: { level: 1, textAlign: "center" },
            content: [{ type: "text", text: "Alex Morgan" }],
          },
          {
            type: "paragraph",
            attrs: { textAlign: "center" },
            content: [
              {
                type: "text",
                text: "San Francisco, CA • alex.morgan@example.com • (415) 555-0192 • linkedin.com/in/alexmorgan",
              },
            ],
          },
        ],
      },
      {
        type: "resumeSection",
        attrs: {
          sectionId: crypto.randomUUID(),
          sectionType: "summary",
          label: "Professional Summary",
        },
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "PROFESSIONAL SUMMARY" }],
          },
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Results-oriented Software Engineer with 5+ years of experience building scalable web applications, collaborating with cross-functional product teams, and improving system reliability.",
              },
            ],
          },
        ],
      },
      {
        type: "resumeSection",
        attrs: {
          sectionId: crypto.randomUUID(),
          sectionType: "experience",
          label: "Experience",
        },
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "EXPERIENCE" }],
          },
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                marks: [{ type: "bold" }],
                text: "Senior Software Engineer — Northstar Labs",
              },
              {
                type: "text",
                text: "  |  2023 – Present",
              },
            ],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      {
                        type: "text",
                        text: "Architected Next.js and TypeScript customer portal serving 120K+ monthly active users, cutting median page load time by 38%.",
                      },
                    ],
                  },
                ],
              },
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      {
                        type: "text",
                        text: "Designed PostgreSQL indexing and API caching layer that reduced p95 query latency from 420ms to 85ms.",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        type: "resumeSection",
        attrs: {
          sectionId: crypto.randomUUID(),
          sectionType: "skills",
          label: "Skills",
        },
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "SKILLS" }],
          },
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "TypeScript, React, Next.js, Node.js, PostgreSQL, REST APIs, Tailwind CSS, Automated Testing, CI/CD",
              },
            ],
          },
        ],
      },
      {
        type: "resumeSection",
        attrs: {
          sectionId: crypto.randomUUID(),
          sectionType: "education",
          label: "Education",
        },
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "EDUCATION" }],
          },
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                marks: [{ type: "bold" }],
                text: "B.S. in Computer Science",
              },
              {
                type: "text",
                text: " — University of California, Davis (2019)",
              },
            ],
          },
        ],
      },
    ],
  };
}

export function extractPlainTextFromContent(doc: ProseMirrorNode): string {
  try {
    return generateText(doc, createResumeExtensions(), {
      blockSeparator: "\n",
    }).trim();
  } catch {
    return extractTextFallback(doc).trim();
  }
}

function extractTextFallback(node: ProseMirrorNode): string {
  if (node.text) return node.text;
  if (!node.content || node.content.length === 0) return "";
  return node.content.map(extractTextFallback).join("\n");
}

export function extractSectionsForAI(
  doc: ProseMirrorNode,
): ExtractedResumeSection[] {
  const nodes = doc.content ?? [];
  const sections: ExtractedResumeSection[] = [];

  for (const node of nodes) {
    if (node.type === "resumeSection") {
      const attrs = node.attrs ?? {};
      const sectionId =
        typeof attrs.sectionId === "string" ? attrs.sectionId : null;
      const sectionType = (
        typeof attrs.sectionType === "string" ? attrs.sectionType : "custom"
      ) as ResumeSectionType;
      const label = typeof attrs.label === "string" ? attrs.label : "Section";
      const text = extractTextFallback(node).trim();
      sections.push({ sectionId, sectionType, label, text });
    } else if (node.type === "resumeHeader") {
      sections.push({
        sectionId: null,
        sectionType: "custom",
        label: "Header / Contact",
        text: extractTextFallback(node).trim(),
      });
    }
  }

  return sections;
}
