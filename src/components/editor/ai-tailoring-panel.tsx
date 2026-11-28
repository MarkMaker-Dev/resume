"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Edit3,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AIRecommendationRecord,
  TailoringSessionRecord,
} from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface AiTailoringPanelProps {
  resumeId: string;
  resumeTitle: string;
  onClose: () => void;
}

export function AiTailoringPanel({
  resumeId,
  resumeTitle,
  onClose,
}: AiTailoringPanelProps) {
  const router = useRouter();
  const [jobTitle, setJobTitle] = React.useState("");
  const [companyName, setCompanyName] = React.useState("");
  const [jobDescription, setJobDescription] = React.useState("");

  const [session, setSession] = React.useState<TailoringSessionRecord | null>(
    null,
  );
  const [recommendations, setRecommendations] = React.useState<
    AIRecommendationRecord[]
  >([]);
  const [analyzing, setAnalyzing] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [editingRecId, setEditingRecId] = React.useState<string | null>(null);
  const [editDraft, setEditDraft] = React.useState("");

  const approvedCount = recommendations.filter(
    (r) => r.status === "accepted" || r.status === "edited",
  ).length;

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAnalyzing(true);
    try {
      const res = await fetch("/api/tailoring/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceResumeId: resumeId,
          jobTitle,
          companyName: companyName || undefined,
          jobDescription,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload?.error?.message ?? "Failed to analyze job description.");
        return;
      }
      setSession(payload.session);
      setRecommendations(payload.recommendations ?? []);
    } catch {
      setError("Network error while analyzing job description.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleDecision(
    recId: string,
    status: "pending" | "accepted" | "rejected" | "edited",
    userEditedContent?: string,
  ) {
    if (!session) return;
    setError(null);

    const res = await fetch(
      `/api/tailoring/${session.id}/recommendations/${recId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, userEditedContent }),
      },
    );

    const payload = await res.json();
    if (!res.ok) {
      setError(payload?.error?.message ?? "Failed to update recommendation.");
      return;
    }

    setRecommendations((prev) =>
      prev.map((r) => (r.id === recId ? payload.recommendation : r)),
    );
    if (editingRecId === recId) {
      setEditingRecId(null);
      setEditDraft("");
    }
  }

  async function handleCreateTailoredResume() {
    if (!session) return;
    setApplying(true);
    setError(null);
    try {
      const res = await fetch(`/api/tailoring/${session.id}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload?.error?.message ?? "Failed to create tailored resume.");
        return;
      }
      router.push(`/editor/${payload.tailoredResume.id}`);
    } catch {
      setError("Network error while creating tailored resume.");
    } finally {
      setApplying(false);
    }
  }

  const alignmentSummary = session?.analysis_result?.resumeAlignmentSummary as
    | {
        matchedStrengths?: string[];
        gapsOrUnclearAreas?: string[];
        estimatedRelevanceScore?: number;
        scoreDisclaimer?: string;
      }
    | undefined;

  return (
    <aside
      aria-label="AI Tailoring Assistant"
      className="flex h-full w-full flex-col border-l border-slate-200 bg-white lg:w-[420px] shrink-0"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#20334D]" />
          <div>
            <h2 className="text-sm font-semibold text-[#20334D]">
              AI Tailoring Assistant
            </h2>
            <p className="text-[11px] text-slate-500">
              Source: {resumeTitle} (unchanged)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI panel"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!session ? (
          <form onSubmit={handleAnalyze} className="space-y-4">
            <div className="rounded-lg border border-[#8CAED6]/40 bg-[#8CAED6]/10 p-3 text-xs text-slate-700">
              Your source resume will remain untouched. Approved changes generate
              a separate tailored resume copy.
            </div>

            <div>
              <label
                htmlFor="jobTitle"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Target Job Title *
              </label>
              <Input
                id="jobTitle"
                required
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g. Senior Frontend Engineer"
              />
            </div>

            <div>
              <label
                htmlFor="companyName"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Company Name
              </label>
              <Input
                id="companyName"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Acme Corp"
              />
            </div>

            <div>
              <label
                htmlFor="jobDescription"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Job Description *
              </label>
              <Textarea
                id="jobDescription"
                required
                minLength={50}
                rows={10}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the full job description here (minimum 50 characters)..."
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Privacy notice: Resume content and job details are sent to Google
              Gemini solely to generate tailoring recommendations.
            </p>

            <Button type="submit" className="w-full" disabled={analyzing}>
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Analyzing Resume &
                  JD...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Analyze & Recommend
                </>
              )}
            </Button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  {session.job_title}
                  {session.company_name ? ` — ${session.company_name}` : ""}
                </p>
                {alignmentSummary?.estimatedRelevanceScore !== undefined && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    Estimated relevance indicator:{" "}
                    <span className="font-semibold text-[#20334D]">
                      {alignmentSummary.estimatedRelevanceScore}%
                    </span>
                  </p>
                )}
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSession(null);
                  setRecommendations([]);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> New JD
              </Button>
            </div>

            {alignmentSummary?.scoreDisclaimer && (
              <p className="rounded-md bg-slate-50 p-2 text-[11px] text-slate-500">
                {alignmentSummary.scoreDisclaimer}
              </p>
            )}

            <div className="space-y-3">
              {recommendations.map((rec) => {
                const isEditing = editingRecId === rec.id;
                const displaySuggestion =
                  rec.status === "edited" && rec.user_edited_content
                    ? rec.user_edited_content
                    : rec.suggested_content;

                return (
                  <div
                    key={rec.id}
                    className={`rounded-xl border p-3.5 text-xs transition-colors ${
                      rec.status === "accepted" || rec.status === "edited"
                        ? "border-emerald-300 bg-emerald-50/40"
                        : rec.status === "rejected"
                          ? "border-slate-200 bg-slate-50 opacity-60"
                          : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="tailored" className="capitalize">
                          {rec.recommendation_type}
                        </Badge>
                        <span className="font-medium capitalize text-slate-600">
                          {rec.target_section_type}
                        </span>
                      </div>
                      {rec.status !== "pending" && (
                        <Badge
                          variant={
                            rec.status === "rejected" ? "danger" : "success"
                          }
                          className="capitalize"
                        >
                          {rec.status}
                        </Badge>
                      )}
                    </div>

                    <p className="mb-2 text-slate-700">{rec.reason}</p>
                    <p className="mb-2 text-[11px] text-slate-500">
                      <span className="font-medium">Requirement:</span>{" "}
                      {rec.related_requirement}
                    </p>

                    {rec.original_content && (
                      <div className="mb-2 rounded-md bg-red-50/60 p-2 text-[11px] text-slate-700">
                        <span className="block font-semibold text-red-700">
                          Current:
                        </span>
                        {rec.original_content}
                      </div>
                    )}

                    {isEditing ? (
                      <div className="space-y-2">
                        <Textarea
                          rows={4}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="text-xs"
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            onClick={() =>
                              handleDecision(rec.id, "edited", editDraft)
                            }
                          >
                            Save & Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingRecId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      displaySuggestion && (
                        <div className="mb-3 rounded-md bg-emerald-50/70 p-2 text-[11px] text-slate-800">
                          <span className="block font-semibold text-emerald-800">
                            {rec.recommendation_type === "clarify"
                              ? "Clarification Needed:"
                              : "Suggested:"}
                          </span>
                          {displaySuggestion}
                        </div>
                      )
                    )}

                    {!isEditing && (
                      <div className="flex flex-wrap gap-1.5">
                        {rec.recommendation_type !== "clarify" && (
                          <Button
                            size="sm"
                            variant={
                              rec.status === "accepted" ? "default" : "outline"
                            }
                            onClick={() => handleDecision(rec.id, "accepted")}
                          >
                            <Check className="h-3.5 w-3.5" /> Accept
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingRecId(rec.id);
                            setEditDraft(displaySuggestion || "");
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />{" "}
                          {rec.recommendation_type === "clarify"
                            ? "Answer & Add"
                            : "Edit"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDecision(rec.id, "rejected")}
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {session && (
        <div className="border-t border-slate-200 bg-slate-50 p-4">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-600">
            <span>Approved recommendations</span>
            <span className="font-semibold text-slate-900">
              {approvedCount} of {recommendations.length}
            </span>
          </div>
          <Button
            className="w-full"
            disabled={applying || approvedCount === 0}
            onClick={handleCreateTailoredResume}
          >
            {applying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Creating Tailored
                Copy...
              </>
            ) : (
              "Generate Tailored Resume"
            )}
          </Button>
        </div>
      )}
    </aside>
  );
}
