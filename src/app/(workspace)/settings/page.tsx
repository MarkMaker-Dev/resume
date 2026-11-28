import { createClient } from "@/lib/supabase/server";
import { SettingsClient } from "@/components/workspace/settings-client";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = user
    ? await supabase
        .from("users")
        .select("email, full_name, preferences")
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };

  const defaultPaperSize =
    (profile?.preferences as { defaultPaperSize?: "letter" | "a4" } | null)
      ?.defaultPaperSize ?? "letter";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#20334D]">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your profile, default paper formatting, and account security.
        </p>
      </div>

      <SettingsClient
        email={profile?.email ?? user?.email ?? ""}
        initialFullName={profile?.full_name ?? ""}
        initialPaperSize={defaultPaperSize}
      />
    </div>
  );
}
