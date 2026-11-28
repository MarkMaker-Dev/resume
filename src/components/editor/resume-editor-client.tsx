"use client";

import * as React from "react";
import Link from "next/link";
import { EditorContent, useEditor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  CheckCircle2,
  Crown,
  Download,
  GitBranch,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
  Underline as UnderlineIcon,
  Undo2,
  AlertTriangle,
} from "lucide-react";
import {
  createResumeExtensions,
  type ResumeSectionType,
} from "@/lib/tiptap/extensions";
import type {
  DocumentSettings,
  ProseMirrorNode,
  ResumeRecord,
} from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AiTailoringPanel } from "@/components/editor/ai-tailoring-panel";

type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

const FONT_FAMILIES = [
  "Inter",
  "Georgia",
  "Roboto",
  "Lato",
  "Merriweather",
  "JetBrains Mono",
];

const FONT_SIZES = ["9pt", "10pt", "10.5pt", "11pt", "12pt", "14pt", "18pt", "20pt"];

const SECTION_OPTIONS: Array<{ type: ResumeSectionType; label: string }> = [
  { type: "summary", label: "Professional Summary" },
  { type: "experience", label: "Experience" },
  { type: "skills", label: "Skills" },
  { type: "projects", label: "Projects" },
  { type: "education", label: "Education" },
  { type: "certifications", label: "Certifications" },
  { type: "custom", label: "Custom Section" },
];

export function ResumeEditorClient({
  initialResume,
  parentTitle,
  openTailorInitially,
}: {
  initialResume: ResumeRecord;
  parentTitle: string | null;
  openTailorInitially: boolean;
}) {
  const [title, setTitle] = React.useState(initialResume.title);
  const [settings, setSettings] = React.useState<DocumentSettings>(
    initialResume.document_settings,
  );
  const [saveState, setSaveState] = React.useState<SaveState>("saved");
  const [aiOpen, setAiOpen] = React.useState(openTailorInitially);
  const [exporting, setExporting] = React.useState(false);
  const [sectionMenuOpen, setSectionMenuOpen] = React.useState(false);
  const [localRecoveryAvailable, setLocalRecoveryAvailable] =
    React.useState(false);

  const revisionRef = React.useRef(initialResume.revision);
  const latestContentRef = React.useRef<ProseMirrorNode>(
    initialResume.content_json,
  );
  const latestTitleRef = React.useRef(initialResume.title);
  const latestSettingsRef = React.useRef(initialResume.document_settings);
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const isMountedRef = React.useRef(true);

  const localDraftKey = `resume-studio:draft:${initialResume.id}`;

  const persistToServer = React.useCallback(
    async (attempt = 0): Promise<void> => {
      if (!isMountedRef.current) return;
      setSaveState("saving");

      try {
        const res = await fetch(`/api/resumes/${initialResume.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedRevision: revisionRef.current,
            title: latestTitleRef.current,
            contentJson: latestContentRef.current,
            documentSettings: latestSettingsRef.current,
          }),
        });

        if (res.status === 409) {
          setSaveState("conflict");
          return;
        }

        if (!res.ok) {
          throw new Error(`Save failed with status ${res.status}`);
        }

        const data = await res.json();
        revisionRef.current = data.resume.revision;
        localStorage.removeItem(localDraftKey);
        if (isMountedRef.current) {
          setSaveState("saved");
        }
      } catch {
        if (attempt < 2) {
          const backoffMs = 2000 * Math.pow(2, attempt);
          setTimeout(() => {
            void persistToServer(attempt + 1);
          }, backoffMs);
        } else if (isMountedRef.current) {
          setSaveState("error");
        }
      }
    },
    [initialResume.id, localDraftKey],
  );

  const scheduleAutosave = React.useCallback(() => {
    setSaveState("dirty");
    try {
      localStorage.setItem(
        localDraftKey,
        JSON.stringify({
          revision: revisionRef.current,
          title: latestTitleRef.current,
          contentJson: latestContentRef.current,
          documentSettings: latestSettingsRef.current,
          savedAt: Date.now(),
        }),
      );
    } catch {
      // Ignore storage quota errors
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      void persistToServer(0);
    }, 1500);
  }, [localDraftKey, persistToServer]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: createResumeExtensions(),
    content: initialResume.content_json,
    onUpdate: ({ editor: ed }) => {
      latestContentRef.current = ed.getJSON() as ProseMirrorNode;
      scheduleAutosave();
    },
  });

  // Check for unsaved local recovery draft on mount
  React.useEffect(() => {
    isMountedRef.current = true;
    try {
      const raw = localStorage.getItem(localDraftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { revision?: number };
        if (parsed.revision === initialResume.revision) {
          setLocalRecoveryAvailable(true);
        } else {
          localStorage.removeItem(localDraftKey);
        }
      }
    } catch {
      // Ignore
    }

    return () => {
      isMountedRef.current = false;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [initialResume.revision, localDraftKey]);

  // Warn before unloading with pending edits
  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveState === "dirty" || saveState === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [saveState]);

  function handleRestoreLocalDraft() {
    if (!editor) return;
    try {
      const raw = localStorage.getItem(localDraftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        title?: string;
        contentJson?: ProseMirrorNode;
        documentSettings?: DocumentSettings;
      };
      if (parsed.contentJson) {
        editor.commands.setContent(parsed.contentJson);
        latestContentRef.current = parsed.contentJson;
      }
      if (parsed.title) {
        setTitle(parsed.title);
        latestTitleRef.current = parsed.title;
      }
      if (parsed.documentSettings) {
        setSettings(parsed.documentSettings);
        latestSettingsRef.current = parsed.documentSettings;
      }
      setLocalRecoveryAvailable(false);
      void persistToServer(0);
    } catch {
      setLocalRecoveryAvailable(false);
    }
  }

  async function handleExportPdf() {
    if (saveState === "dirty") {
      await persistToServer(0);
    }
    setExporting(true);
    try {
      const res = await fetch(`/api/resumes/${initialResume.id}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paperSize: settings.paperSize }),
      });
      if (!res.ok) {
        alert("Failed to generate PDF. Check server logs / Chromium setup.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${title.replace(/\s+/g, "-") || "resume"}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    latestTitleRef.current = nextTitle;
    scheduleAutosave();
  }

  function handlePaperSizeChange(paperSize: "letter" | "a4") {
    const next = { ...settings, paperSize };
    setSettings(next);
    latestSettingsRef.current = next;
    scheduleAutosave();
  }

  const pageWidthPx = settings.paperSize === "a4" ? 794 : 816;

  return (
    <div className="flex h-screen flex-col bg-[#F1F5F9]">
      {/* Top Navigation Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/resumes"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            title="Back to My Resumes"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <input
            aria-label="Document title"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            className="min-w-[160px] max-w-[320px] truncate rounded-md border border-transparent px-2 py-1 text-sm font-semibold text-slate-900 hover:border-slate-200 focus:border-[#20334D] focus:outline-none"
          />

          <Badge
            variant={
              initialResume.resume_type === "master"
                ? "master"
                : initialResume.resume_type === "tailored"
                  ? "tailored"
                  : "standard"
            }
          >
            {initialResume.resume_type === "master" && (
              <Crown className="h-3 w-3" />
            )}
            {initialResume.resume_type === "tailored" && (
              <GitBranch className="h-3 w-3" />
            )}
            <span className="capitalize">{initialResume.resume_type}</span>
          </Badge>

          {parentTitle && (
            <span className="hidden text-xs text-slate-500 xl:inline">
              from {parentTitle}
            </span>
          )}

          <span
            aria-live="polite"
            className="hidden items-center gap-1 text-xs text-slate-500 sm:inline-flex"
          >
            {saveState === "saved" && (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Saved
              </>
            )}
            {saveState === "dirty" && "Unsaved changes..."}
            {saveState === "saving" && (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
              </>
            )}
            {saveState === "error" && (
              <button
                type="button"
                onClick={() => void persistToServer(0)}
                className="inline-flex items-center gap-1 text-red-600 underline cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5" /> Save failed — Retry
              </button>
            )}
            {saveState === "conflict" && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1 text-amber-700 underline cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5" /> Newer version on server
                — Reload
              </button>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => editor?.chain().focus().undo().run()}
            disabled={!editor?.can().undo()}
            title="Undo"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => editor?.chain().focus().redo().run()}
            disabled={!editor?.can().redo()}
            title="Redo"
          >
            <Redo2 className="h-4 w-4" />
          </Button>

          <Button
            size="sm"
            variant={aiOpen ? "default" : "secondary"}
            onClick={() => setAiOpen((v) => !v)}
          >
            <Sparkles className="h-4 w-4" /> AI Tailor
          </Button>

          <Button size="sm" onClick={handleExportPdf} disabled={exporting}>
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Exporting...
              </>
            ) : (
              <>
                <Download className="h-4 w-4" /> Export PDF
              </>
            )}
          </Button>
        </div>
      </header>

      {/* Formatting Toolbar */}
      <div
        role="toolbar"
        aria-label="Document formatting toolbar"
        className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-200 bg-white px-4 py-1.5 text-xs"
      >
        <select
          aria-label="Font family"
          onChange={(e) =>
            editor?.chain().focus().setFontFamily(e.target.value).run()
          }
          defaultValue={settings.fontFamily}
          className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
        >
          {FONT_FAMILIES.map((font) => (
            <option key={font} value={font}>
              {font}
            </option>
          ))}
        </select>

        <select
          aria-label="Font size"
          onChange={(e) =>
            editor?.chain().focus().setFontSize(e.target.value).run()
          }
          defaultValue="10.5pt"
          className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
        >
          {FONT_SIZES.map((sz) => (
            <option key={sz} value={sz}>
              {sz}
            </option>
          ))}
        </select>

        <div className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          aria-label="Bold"
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={`rounded p-1.5 cursor-pointer ${
            editor?.isActive("bold")
              ? "bg-[#20334D] text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label="Italic"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={`rounded p-1.5 cursor-pointer ${
            editor?.isActive("italic")
              ? "bg-[#20334D] text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label="Underline"
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          className={`rounded p-1.5 cursor-pointer ${
            editor?.isActive("underline")
              ? "bg-[#20334D] text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </button>

        <input
          type="color"
          aria-label="Text color"
          defaultValue="#0f172a"
          onChange={(e) =>
            editor?.chain().focus().setColor(e.target.value).run()
          }
          className="h-6 w-6 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
        />

        <div className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          aria-label="Align left"
          onClick={() => editor?.chain().focus().setTextAlign("left").run()}
          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Align center"
          onClick={() => editor?.chain().focus().setTextAlign("center").run()}
          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Align right"
          onClick={() => editor?.chain().focus().setTextAlign("right").run()}
          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <AlignRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Justify"
          onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </button>

        <div className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          aria-label="Bullet list"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          className={`rounded p-1.5 cursor-pointer ${
            editor?.isActive("bulletList")
              ? "bg-[#20334D] text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Numbered list"
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          className={`rounded p-1.5 cursor-pointer ${
            editor?.isActive("orderedList")
              ? "bg-[#20334D] text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>

        <select
          aria-label="Line spacing"
          defaultValue={String(settings.lineHeight)}
          onChange={(e) =>
            editor?.chain().focus().setLineHeight(e.target.value).run()
          }
          className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
        >
          <option value="1.15">1.15 spacing</option>
          <option value="1.35">1.35 spacing</option>
          <option value="1.5">1.5 spacing</option>
          <option value="1.75">1.75 spacing</option>
        </select>

        <div className="mx-1 h-4 w-px bg-slate-200" />

        <div className="relative">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => setSectionMenuOpen((v) => !v)}
          >
            <Plus className="h-3.5 w-3.5" /> Add Section
          </Button>
          {sectionMenuOpen && (
            <div className="absolute top-8 left-0 z-20 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              {SECTION_OPTIONS.map((sec) => (
                <button
                  key={sec.type}
                  type="button"
                  onClick={() => {
                    editor
                      ?.chain()
                      .focus()
                      .insertResumeSection({
                        sectionId: crypto.randomUUID(),
                        sectionType: sec.type,
                        label: sec.label,
                      })
                      .run();
                    setSectionMenuOpen(false);
                  }}
                  className="block w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {sec.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          title="Insert Page Break"
          onClick={() => editor?.chain().focus().insertPageBreak().run()}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <Scissors className="h-3.5 w-3.5" /> Page Break
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          <span className="text-slate-500">Paper:</span>
          <select
            aria-label="Paper size"
            value={settings.paperSize}
            onChange={(e) =>
              handlePaperSizeChange(e.target.value as "letter" | "a4")
            }
            className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
          >
            <option value="letter">US Letter</option>
            <option value="a4">A4</option>
          </select>
        </div>
      </div>

      {localRecoveryAvailable && (
        <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <span>
            An unsaved local draft from a previous session was found for this
            document.
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={handleRestoreLocalDraft}>
              Restore Draft
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                localStorage.removeItem(localDraftKey);
                setLocalRecoveryAvailable(false);
              }}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Workspace Area: Centered Document Canvas + Optional Right AI Panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
          <div
            className="rs-editor-canvas mx-auto rounded-sm border border-slate-200 bg-white shadow-md"
            style={{
              width: `${pageWidthPx}px`,
              minHeight: settings.paperSize === "a4" ? "1123px" : "1056px",
              padding: `${settings.margins.top}px ${settings.margins.right}px ${settings.margins.bottom}px ${settings.margins.left}px`,
              fontFamily: settings.fontFamily,
              fontSize: `${settings.baseFontSize}pt`,
              lineHeight: settings.lineHeight,
            }}
          >
            <EditorContent editor={editor} />
          </div>
        </div>

        {aiOpen && (
          <AiTailoringPanel
            resumeId={initialResume.id}
            resumeTitle={title}
            onClose={() => setAiOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
