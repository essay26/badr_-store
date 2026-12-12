import { requirePerm } from "@/lib/admin/staff";
import { createServerSupabase } from "@/lib/supabase/server";
import { DEFAULT_SETTINGS } from "@/lib/data";
import { PageTitle } from "@/components/admin/ui";
import { SettingsForm } from "@/components/admin/SettingsForm";
import type { Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requirePerm("store.manage");
  const db = await createServerSupabase();
  const { data } = await db.from("settings").select("*").eq("id", 1).maybeSingle();
  return (
    <>
      <PageTitle title="إعدادات المتجر" subtitle="الاسم والشعار ورقم واتساب ومعلومات التواصل." />
      <SettingsForm initial={{ ...DEFAULT_SETTINGS, ...(data as Partial<Settings> | null) }} />
    </>
  );
}
