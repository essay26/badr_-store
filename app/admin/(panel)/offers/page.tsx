import { requirePerm } from "@/lib/admin/staff";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/ui";
import { OffersAdmin } from "@/components/admin/CrudPages";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePerm("store.manage");
  const db = await createServerSupabase();
  const { data } = await db.from("offers").select("*").order("created_at", { ascending: false });
  return (
    <>
      <PageTitle title="العروض والخصومات" subtitle="أنشئ عروضًا موسمية أو أكواد خصم. العرض بدون كود يُطبَّق تلقائيًا." />
      <OffersAdmin initial={data ?? []} />
    </>
  );
}
