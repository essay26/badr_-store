import { requirePerm } from "@/lib/admin/staff";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/ui";
import { CategoriesAdmin } from "@/components/admin/CrudPages";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePerm("store.manage");
  const db = await createServerSupabase();
  const { data } = await db.from("categories").select("*").order("sort_order");
  return (
    <>
      <PageTitle title="التصنيفات" subtitle="نظّم منتجاتك في تصنيفات. أضف أي عدد من التصنيفات." />
      <CategoriesAdmin initial={data ?? []} />
    </>
  );
}
