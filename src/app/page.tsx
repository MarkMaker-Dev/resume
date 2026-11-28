import Link from "next/link";
import { ArrowRight, CheckCircle2, FileText, ShieldCheck, Sparkles } from "lucide-react";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#20334D] text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold text-[#20334D]">
              Resume Studio
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#20334D] px-4 py-2 text-sm font-medium text-white hover:bg-[#19283d]"
            >
              Get Started <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-20">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8CAED6]/50 bg-[#8CAED6]/15 px-3 py-1 text-xs font-medium text-[#20334D]">
            One master resume. Every opportunity.
          </span>
          <h1 className="mt-6 text-4xl font-bold tracking-tight text-[#20334D] sm:text-5xl">
            Stop rebuilding your resume from scratch for every job
          </h1>
          <p className="mt-5 text-lg text-slate-600">
            Maintain one comprehensive Master Resume in a clean, Google Docs-inspired
            editor. Paste a job description, review evidence-grounded AI
            recommendations, and generate separate tailored resumes without touching
            your source document.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-[#20334D] px-6 py-3 text-base font-medium text-white shadow-sm hover:bg-[#19283d]"
            >
              Create Your Master Resume <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3 text-base font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign in to Workspace
            </Link>
          </div>
        </div>

        <div className="mt-20 grid gap-6 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#20334D]/10 text-[#20334D]">
              <FileText className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Document-First Editor
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Write freely with familiar formatting, semantic resume sections,
              automatic saving, and selectable A4 or US Letter PDF exports.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#8CAED6]/25 text-[#20334D]">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              AI Tailoring Assistant
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Analyze job descriptions side-by-side. Accept, edit, or reject each
              recommendation before generating an independent tailored copy.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Zero Fabrication Guardrails
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              AI never invents skills, employers, or dates. When evidence is missing,
              Resume Studio asks you to clarify instead of fabricating details.
            </p>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-center gap-6 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Master resume stays unchanged
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" /> ATS-friendly selectable PDFs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Private row-level isolated storage
          </span>
        </div>
      </main>
    </div>
  );
}
