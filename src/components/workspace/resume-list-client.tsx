"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  Crown,
  FilePlus2,
  GitBranch,
  Pencil,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import type { ResumeSummary } from "@/types/database";
import { formatRelativeDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface ResumeListClientProps {
  initialResumes: ResumeSummary[];
  mode: "all" | "starred" | "dashboard";
}

export function ResumeListClient({
  initialResumes,
  mode,
}: ResumeListClientProps) {
  const router = useRouter();
  const [resumes, setResumes] = React.useState<ResumeSummary[]>(initialResumes);
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<
    "all" | "master" | "tailored" | "standard"
  >("all");
  const [sort, setSort] = React.useState<"updated_desc" | "updated_asc" | "title_asc">(
    "updated_desc",
  );
  const [creating, setCreating] = React.useState(false);

  // Rename & Delete dialog states
  const [renameTarget, setRenameTarget] = React.useState<ResumeSummary | null>(null);
  const [renameValue, setRenameValue] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<ResumeSummary | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const visibleResumes = React.useMemo(() => {
    let list = [...resumes];
    if (mode === "starred") {
      list = list.filter((r) => r.is_starred);
    } else if (typeFilter !== "all") {
      list = list.filter((r) => r.resume_type === typeFilter);
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((r) => r.title.toLowerCase().includes(q));
    }

    list.sort((a, b) => {
      if (sort === "title_asc") return a.title.localeCompare(b.title);
      if (sort === "updated_asc") {
        return new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
      }
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });

    return mode === "dashboard" ? list.slice(0, 6) : list;
  }, [resumes, mode, typeFilter, search, sort]);

  const masterResume = resumes.find((r) => r.resume_type === "master") ?? null;

  async function handleCreateResume(
    resumeType: "master" | "standard",
    template: "starter" | "blank" = "starter",
  ) {
    setCreating(true);
    try {
      const res = await fetch("/api/resumes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeType,
          template,
          title:
            resumeType === "master" ? "Master Resume" : "Untitled Resume",
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      router.push(`/editor/${data.resume.id}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStar(resume: ResumeSummary) {
    setBusyId(resume.id);
    try {
      const res = await fetch(`/api/resumes/${resume.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isStarred: !resume.is_starred }),
      });
      if (!res.ok) return;
      const { resume: updated } = await res.json();
      setResumes((prev) =>
        prev.map((r) =>
          r.id === resume.id
            ? { ...r, is_starred: updated.is_starred, revision: updated.revision }
            : r,
        ),
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSetMaster(resume: ResumeSummary) {
    setBusyId(resume.id);
    try {
      const res = await fetch(`/api/resumes/${resume.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeType: "master" }),
      });
      if (!res.ok) return;
      const { resume: updated } = await res.json();
      setResumes((prev) =>
        prev.map((r) =>
          r.id === resume.id
            ? { ...r, resume_type: "master", revision: updated.revision }
            : r,
        ),
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(resume: ResumeSummary) {
    setBusyId(resume.id);
    try {
      const res = await fetch(`/api/resumes/${resume.id}/duplicate`, {
        method: "POST",
      });
      if (!res.ok) return;
      const { resume: created } = await res.json();
      setResumes((prev) => [
        {
          id: created.id,
          title: created.title,
          resume_type: created.resume_type,
          parent_resume_id: created.parent_resume_id,
          parent_title: resume.parent_title ?? null,
          is_starred: created.is_starred,
          revision: created.revision,
          created_at: created.created_at,
          updated_at: created.updated_at,
        },
        ...prev,
      ]);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setBusyId(renameTarget.id);
    try {
      const res = await fetch(`/api/resumes/${renameTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: renameValue.trim() }),
      });
      if (!res.ok) return;
      const { resume: updated } = await res.json();
      setResumes((prev) =>
        prev.map((r) =>
          r.id === renameTarget.id
            ? {
                ...r,
                title: updated.title,
                revision: updated.revision,
                updated_at: updated.updated_at,
              }
            : r,
        ),
      );
      setRenameTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/resumes/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setResumes((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {mode === "dashboard" && (
        <Card className="border-[#8CAED6]/50 bg-gradient-to-r from-[#20334D] to-[#2c4669] p-6 text-white">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium">
                <Crown className="h-3.5 w-3.5" /> Master Resume
              </div>
              <h2 className="mt-2 text-xl font-bold">
                {masterResume
                  ? masterResume.title
                  : "Establish your Master Resume"}
              </h2>
              <p className="mt-1 text-sm text-slate-200">
                {masterResume
                  ? `Last updated ${formatRelativeDate(masterResume.updated_at)}. Tailor this source document for any job description without altering it.`
                  : "Create one comprehensive source document with all your experience, skills, and projects."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {masterResume ? (
                <>
                  <Link href={`/editor/${masterResume.id}`}>
                    <Button
                      variant="secondary"
                      className="bg-white text-[#20334D] hover:bg-slate-100"
                    >
                      Open Master Resume
                    </Button>
                  </Link>
                  <Link href={`/editor/${masterResume.id}?tailor=1`}>
                    <Button className="border border-white/25 bg-[#8CAED6] text-[#20334D] hover:bg-[#7ea3ce]">
                      <Sparkles className="h-4 w-4" /> Tailor for a Job
                    </Button>
                  </Link>
                </>
              ) : (
                <Button
                  onClick={() => handleCreateResume("master", "starter")}
                  disabled={creating}
                  className="bg-white text-[#20334D] hover:bg-slate-100"
                >
                  <FilePlus2 className="h-4 w-4" /> Create Master Resume
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          {mode !== "dashboard" && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search resumes..."
                className="pl-9"
              />
            </div>
          )}

          {mode === "all" && (
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              {(["all", "master", "tailored", "standard"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTypeFilter(tab)}
                  className={`rounded-md px-3 py-1.5 font-medium capitalize cursor-pointer ${
                    typeFilter === tab
                      ? "bg-[#20334D] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          )}

          {mode !== "dashboard" && (
            <select
              aria-label="Sort resumes"
              value={sort}
              onChange={(e) =>
                setSort(
                  e.target.value as "updated_desc" | "updated_asc" | "title_asc",
                )
              }
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
            >
              <option value="updated_desc">Last modified (newest)</option>
              <option value="updated_asc">Last modified (oldest)</option>
              <option value="title_asc">Title (A–Z)</option>
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => handleCreateResume("standard", "blank")}
            disabled={creating}
          >
            Blank Resume
          </Button>
          <Button
            onClick={() => handleCreateResume("standard", "starter")}
            disabled={creating}
          >
            <FilePlus2 className="h-4 w-4" /> New Resume
          </Button>
        </div>
      </div>

      {visibleResumes.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No resumes match this view yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create a starter resume or designate a master resume to begin.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={() => handleCreateResume("master", "starter")}>
              Create Master Resume
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleResumes.map((resume) => (
            <Card
              key={resume.id}
              className="flex flex-col justify-between p-5 transition-shadow hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Badge
                    variant={
                      resume.resume_type === "master"
                        ? "master"
                        : resume.resume_type === "tailored"
                          ? "tailored"
                          : "standard"
                    }
                  >
                    {resume.resume_type === "master" && (
                      <Crown className="h-3 w-3" />
                    )}
                    {resume.resume_type === "tailored" && (
                      <GitBranch className="h-3 w-3" />
                    )}
                    <span className="capitalize">{resume.resume_type}</span>
                  </Badge>

                  <button
                    type="button"
                    aria-label={resume.is_starred ? "Unstar resume" : "Star resume"}
                    disabled={busyId === resume.id}
                    onClick={() => handleToggleStar(resume)}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-amber-500 cursor-pointer"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        resume.is_starred
                          ? "fill-amber-400 text-amber-400"
                          : ""
                      }`}
                    />
                  </button>
                </div>

                <Link
                  href={`/editor/${resume.id}`}
                  className="mt-3 block text-base font-semibold text-slate-900 hover:text-[#20334D] hover:underline"
                >
                  {resume.title}
                </Link>

                {resume.resume_type === "tailored" && (
                  <p className="mt-1 text-xs text-slate-500">
                    Tailored from:{" "}
                    <span className="font-medium text-slate-700">
                      {resume.parent_title ?? "Deleted Master Resume"}
                    </span>
                  </p>
                )}

                <p className="mt-2 text-xs text-slate-400">
                  Updated {formatRelativeDate(resume.updated_at)}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <Link href={`/editor/${resume.id}`}>
                  <Button size="sm" variant="secondary">
                    Open Editor
                  </Button>
                </Link>

                <div className="flex items-center gap-1">
                  {resume.resume_type === "standard" && (
                    <button
                      type="button"
                      title="Set as Master Resume"
                      disabled={busyId === resume.id}
                      onClick={() => handleSetMaster(resume)}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#20334D] cursor-pointer"
                    >
                      <Crown className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Rename"
                    onClick={() => {
                      setRenameTarget(resume);
                      setRenameValue(resume.title);
                    }}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Duplicate"
                    disabled={busyId === resume.id}
                    onClick={() => handleDuplicate(resume)}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    onClick={() => setDeleteTarget(resume)}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename Resume"
      >
        <form onSubmit={handleRenameSubmit} className="space-y-4">
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            required
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRenameTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busyId !== null}>
              Save Name
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Resume"
        description={
          deleteTarget?.resume_type === "master"
            ? "Deleting a Master Resume is permanent. Existing tailored resumes will remain intact."
            : "This action cannot be undone."
        }
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{" "}
          <span className="font-semibold text-slate-900">
            {deleteTarget?.title}
          </span>
          ?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busyId !== null}
            onClick={handleDeleteConfirm}
          >
            Delete Resume
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
