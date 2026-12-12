import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { FillingManager } from "@/components/admin/erp/FillingManager";

export const dynamic = "force-dynamic";

export default async function AdminFillingPage() {
  const staff = await requirePerm("inventory.view");
  return (
    <>
      <PageTitle title="تعبئة زيت الزيتون" subtitle="حوّل الزيت السائب إلى عبوات جاهزة للبيع. يُخصم السائب وتُضاف العبوات للمخزون تلقائيًا." />
      <FillingManager canAdjust={staffCan(staff, "inventory.adjust")} canCost={staffCan(staff, "inventory.cost")} />
    </>
  );
}
