import { requirePerm } from "@/lib/admin/staff";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/ui";
import { SectionsAdmin } from "@/components/admin/CrudPages";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePerm("store.manage");
  const db = await createServerSupabase();
  const { data } = await db.from("home_sections").select("*").order("sort_order");
  return (
    <>
      <PageTitle title="الصفحة الرئيسية" subtitle="رتّب أقسام الصفحة الرئيسية، عدّل نصوصها، أخفِ أي قسم، أو أضف قسمًا جديدًا." />
      <SectionsAdmin initial={data ?? []} />
    </>
  );
}
