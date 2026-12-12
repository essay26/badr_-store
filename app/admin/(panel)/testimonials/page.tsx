import { requirePerm } from "@/lib/admin/staff";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/ui";
import { TestimonialsAdmin } from "@/components/admin/CrudPages";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePerm("store.manage");
  const db = await createServerSupabase();
  const { data } = await db.from("testimonials").select("*").order("sort_order");
  return (
    <>
      <PageTitle title="آراء العملاء" subtitle="أضف آراء عملائك الحقيقية فقط. يُخفى القسم تلقائيًا إن لم يوجد رأي." />
      <TestimonialsAdmin initial={data ?? []} />
    </>
  );
}
