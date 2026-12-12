import { requirePerm } from "@/lib/admin/staff";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/ui";
import { BannersAdmin } from "@/components/admin/CrudPages";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePerm("store.manage");
  const db = await createServerSupabase();
  const { data } = await db.from("banners").select("*").order("sort_order");
  return (
    <>
      <PageTitle title="البانرات" subtitle="بانرات ترويجية تظهر في الصفحة الرئيسية (مثل العروض الموسمية)." />
      <BannersAdmin initial={data ?? []} />
    </>
  );
}
