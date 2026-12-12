import { requirePerm } from "@/lib/admin/staff";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/ui";
import { DeliveryManager } from "@/components/admin/DeliveryManager";
import type { Governorate } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminDeliveryPage() {
  await requirePerm("store.manage");
  const db = await createServerSupabase();
  const { data } = await db
    .from("governorates")
    .select("id, name_ar, fee, sort_order, is_active, delivery_areas(id, governorate_id, name_ar, fee, sort_order, is_active)")
    .order("sort_order");
  const list = ((data ?? []) as Governorate[]).map((g) => ({
    ...g,
    delivery_areas: [...(g.delivery_areas ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  }));
  return (
    <>
      <PageTitle
        title="التوصيل"
        subtitle="حدّد رسوم التوصيل لكل محافظة، ويمكنك إضافة مناطق برسوم مختلفة. إن تركت الرسوم فارغة سيرى العميل أنها «تُحدد عند التأكيد»."
      />
      <DeliveryManager initial={list} />
    </>
  );
}
