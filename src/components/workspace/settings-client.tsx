"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export function SettingsClient({
  email,
  initialFullName,
  initialPaperSize,
}: {
  email: string;
  initialFullName: string;
  initialPaperSize: "letter" | "a4";
}) {
  const router = useRouter();
  const [fullName, setFullName] = React.useState(initialFullName);
  const [paperSize, setPaperSize] = React.useState<"letter" | "a4">(initialPaperSize);
  const [saving, setSaving] = React.useState(false);
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, defaultPaperSize: paperSize }),
      });
      if (res.ok) {
        setSavedMsg("Settings saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    try {
      const res = await fetch("/api/account", { method: "DELETE" });
      if (res.ok) {
        const supabase = createClient();
        await supabase.auth.signOut();
        router.push("/");
        router.refresh();
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Card className="p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Profile & Preferences
        </h2>
        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Email
            </label>
            <Input value={email} disabled />
          </div>

          <div>
            <label
              htmlFor="fullName"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Full Name
            </label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="paperSize"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Default Paper Size
            </label>
            <select
              id="paperSize"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as "letter" | "a4")}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
            >
              <option value="letter">US Letter (8.5 × 11 in)</option>
              <option value="a4">A4 (210 × 297 mm)</option>
            </select>
          </div>

          {savedMsg && (
            <p className="text-xs font-medium text-emerald-700">{savedMsg}</p>
          )}

          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Settings"}
          </Button>
        </form>
      </Card>

      <Card className="border-red-200 p-6">
        <h2 className="text-base font-semibold text-red-700">Danger Zone</h2>
        <p className="mt-1 text-sm text-slate-600">
          Permanently delete your account, master resume, tailored versions, and
          AI tailoring history.
        </p>
        <div className="mt-4">
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            Delete Account
          </Button>
        </div>
      </Card>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete Account Permanently"
        description="All resumes, version snapshots, and tailoring sessions will be permanently erased."
      >
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={deleting}
            onClick={handleDeleteAccount}
          >
            {deleting ? "Deleting..." : "Confirm Account Deletion"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
