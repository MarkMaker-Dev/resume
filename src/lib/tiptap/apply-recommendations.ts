import type { AIRecommendationRecord, ProseMirrorNode } from "@/types/database";

const YEAR_OR_PRESENT_REGEX = /\b(?:19|20)\d{2}\b|\bpresent\b/gi;

/**
 * Verifies an AI recommendation does not silently mutate or fabricate employment years.
 */
export function hasUnverifiedDateChange(
  originalContent: string,
  suggestedContent: string,
  recommendationType: string,
): boolean {
  if (recommendationType === "clarify" || recommendationType === "remove") {
    return false;
  }
  const origMatches = new Set(
    (originalContent.match(YEAR_OR_PRESENT_REGEX) ?? []).map((s) =>
      s.toLowerCase(),
    ),
  );
  const suggMatches = (suggestedContent.match(YEAR_OR_PRESENT_REGEX) ?? []).map(
    (s) => s.toLowerCase(),
  );

  // If original had years and suggestion altered or introduced new years, flag it
  if (origMatches.size > 0) {
    for (const token of suggMatches) {
      if (!origMatches.has(token)) {
        return true;
      }
    }
  }
  return false;
}

function deepCloneDoc(doc: ProseMirrorNode): ProseMirrorNode {
  return JSON.parse(JSON.stringify(doc)) as ProseMirrorNode;
}

function replaceTextInNode(
  node: ProseMirrorNode,
  search: string,
  replacement: string,
): boolean {
  if (!search.trim()) return false;

  if (typeof node.text === "string" && node.text.includes(search)) {
    node.text = node.text.replace(search, replacement);
    return true;
  }

  if (node.content) {
    for (const child of node.content) {
      if (replaceTextInNode(child, search, replacement)) {
        return true;
      }
    }
    // Fallback: match flattened paragraph text and replace paragraph content cleanly
    if (
      (node.type === "paragraph" || node.type === "heading") &&
      node.content.length > 0
    ) {
      const combined = node.content.map((c) => c.text ?? "").join("");
      if (combined.trim() === search.trim() || combined.includes(search.trim())) {
        const nextText = combined.includes(search.trim())
          ? combined.replace(search.trim(), replacement)
          : replacement;
        node.content = [{ type: "text", text: nextText }];
        return true;
      }
    }
  }

  return false;
}

function appendParagraphToSection(
  sectionNode: ProseMirrorNode,
  text: string,
): void {
  if (!sectionNode.content) {
    sectionNode.content = [];
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const cleanLine = line.replace(/^[-•*]\s+/, "");
    sectionNode.content.push({
      type: "paragraph",
      content: [{ type: "text", text: cleanLine }],
    });
  }
}

function findTargetSectionIndex(
  docContent: ProseMirrorNode[],
  rec: AIRecommendationRecord,
): number {
  if (rec.target_section_id) {
    const byId = docContent.findIndex(
      (n) =>
        n.type === "resumeSection" &&
        n.attrs?.sectionId === rec.target_section_id,
    );
    if (byId !== -1) return byId;
  }
  return docContent.findIndex(
    (n) =>
      n.type === "resumeSection" &&
      n.attrs?.sectionType === rec.target_section_type,
  );
}

/**
 * Pure, immutable patcher: clones sourceDoc and applies approved recommendations.
 * Never mutates sourceDoc in place.
 */
export function applyRecommendationsToDocument(
  sourceDoc: ProseMirrorNode,
  recommendations: AIRecommendationRecord[],
): { patchedDoc: ProseMirrorNode; appliedCount: number } {
  const cloned = deepCloneDoc(sourceDoc);
  if (!cloned.content) {
    cloned.content = [];
  }

  let appliedCount = 0;

  const approved = recommendations.filter(
    (r) => r.status === "accepted" || r.status === "edited",
  );

  for (const rec of approved) {
    const finalText = (
      rec.status === "edited" && rec.user_edited_content
        ? rec.user_edited_content
        : rec.suggested_content
    ).trim();

    const sectionIdx = findTargetSectionIndex(cloned.content, rec);

    if (rec.recommendation_type === "reorder") {
      // Move matched section directly after resumeHeader (index 1 if header exists, else 0)
      if (sectionIdx > 0) {
        const headerOffset = cloned.content[0]?.type === "resumeHeader" ? 1 : 0;
        if (sectionIdx > headerOffset) {
          const [moved] = cloned.content.splice(sectionIdx, 1);
          cloned.content.splice(headerOffset, 0, moved);
          appliedCount += 1;
        }
      }
      continue;
    }

    if (rec.recommendation_type === "remove") {
      if (sectionIdx !== -1 && rec.original_content.trim()) {
        const sectionNode = cloned.content[sectionIdx];
        if (replaceTextInNode(sectionNode, rec.original_content, "")) {
          appliedCount += 1;
        }
      }
      continue;
    }

    if (
      rec.recommendation_type === "rewrite" ||
      rec.recommendation_type === "emphasize"
    ) {
      if (!finalText) continue;
      if (sectionIdx !== -1) {
        const replaced = replaceTextInNode(
          cloned.content[sectionIdx],
          rec.original_content,
          finalText,
        );
        if (replaced) {
          appliedCount += 1;
          continue;
        }
        // If exact text match failed due to minor edits, append clarified rewrite safely
        appendParagraphToSection(cloned.content[sectionIdx], finalText);
        appliedCount += 1;
      }
      continue;
    }

    if (rec.recommendation_type === "add" || rec.recommendation_type === "clarify") {
      if (!finalText) continue;
      if (sectionIdx !== -1) {
        appendParagraphToSection(cloned.content[sectionIdx], finalText);
        appliedCount += 1;
      } else {
        cloned.content.push({
          type: "resumeSection",
          attrs: {
            sectionId: crypto.randomUUID(),
            sectionType: rec.target_section_type,
            label:
              rec.target_section_type.charAt(0).toUpperCase() +
              rec.target_section_type.slice(1),
          },
          content: [
            {
              type: "heading",
              attrs: { level: 2 },
              content: [
                {
                  type: "text",
                  text: rec.target_section_type.toUpperCase(),
                },
              ],
            },
            {
              type: "paragraph",
              content: [{ type: "text", text: finalText }],
            },
          ],
        });
        appliedCount += 1;
      }
    }
  }

  return { patchedDoc: cloned, appliedCount };
}
