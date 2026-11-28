import { Extension, Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextStyle from "@tiptap/extension-text-style";
import FontFamily from "@tiptap/extension-font-family";
import Color from "@tiptap/extension-color";
import TextAlign from "@tiptap/extension-text-align";

export type ResumeSectionType =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "custom";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (fontSize: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
    lineHeight: {
      setLineHeight: (lineHeight: string) => ReturnType;
      unsetLineHeight: () => ReturnType;
    };
    pageBreak: {
      insertPageBreak: () => ReturnType;
    };
    resumeSection: {
      insertResumeSection: (attrs: {
        sectionId: string;
        sectionType: ResumeSectionType;
        label: string;
      }) => ReturnType;
    };
  }
}

export const FontSize = Extension.create({
  name: "fontSize",

  addOptions() {
    return {
      types: ["textStyle"],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) =>
              element.style.fontSize?.replace(/['"]+/g, "") || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain()
            .setMark("textStyle", { fontSize: null })
            .removeEmptyTextStyle()
            .run(),
    };
  },
});

export const LineHeight = Extension.create({
  name: "lineHeight",

  addOptions() {
    return {
      types: ["paragraph", "heading"],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => element.style.lineHeight || null,
            renderHTML: (attributes) => {
              if (!attributes.lineHeight) return {};
              return { style: `line-height: ${attributes.lineHeight}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setLineHeight:
        (lineHeight: string) =>
        ({ commands }) => {
          return this.options.types.every((type: string) =>
            commands.updateAttributes(type, { lineHeight }),
          );
        },
      unsetLineHeight:
        () =>
        ({ commands }) => {
          return this.options.types.every((type: string) =>
            commands.resetAttributes(type, "lineHeight"),
          );
        },
    };
  },
});

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [{ tag: "hr[data-page-break]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "hr",
      mergeAttributes(HTMLAttributes, {
        "data-page-break": "true",
        class: "rs-page-break",
      }),
    ];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain }) =>
          chain().insertContent({ type: this.name }).run(),
    };
  },
});

export const ResumeHeader = Node.create({
  name: "resumeHeader",
  group: "block",
  content: "block+",
  defining: true,

  parseHTML() {
    return [{ tag: "header[data-resume-header]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "header",
      mergeAttributes(HTMLAttributes, {
        "data-resume-header": "true",
        class: "rs-header",
      }),
      0,
    ];
  },
});

export const ResumeSection = Node.create({
  name: "resumeSection",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      sectionId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-section-id"),
        renderHTML: (attrs) =>
          attrs.sectionId ? { "data-section-id": attrs.sectionId } : {},
      },
      sectionType: {
        default: "custom",
        parseHTML: (el) => el.getAttribute("data-section-type") || "custom",
        renderHTML: (attrs) => ({
          "data-section-type": attrs.sectionType || "custom",
        }),
      },
      label: {
        default: "Section",
        parseHTML: (el) => el.getAttribute("data-section-label") || "Section",
        renderHTML: (attrs) => ({
          "data-section-label": attrs.label || "Section",
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "section[data-resume-section]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "section",
      mergeAttributes(HTMLAttributes, {
        "data-resume-section": "true",
        class: "rs-section",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      insertResumeSection:
        ({ sectionId, sectionType, label }) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { sectionId, sectionType, label },
            content: [
              {
                type: "heading",
                attrs: { level: 2 },
                content: [{ type: "text", text: label.toUpperCase() }],
              },
              {
                type: "paragraph",
                content: [{ type: "text", text: "Add details here..." }],
              },
            ],
          }),
    };
  },
});

export function createResumeExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      history: { depth: 150 },
    }),
    Underline,
    TextStyle,
    FontFamily,
    FontSize,
    Color,
    LineHeight,
    TextAlign.configure({
      types: ["heading", "paragraph"],
    }),
    PageBreak,
    ResumeHeader,
    ResumeSection,
  ];
}
