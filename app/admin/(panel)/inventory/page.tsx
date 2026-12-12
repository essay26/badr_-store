import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { InventoryManager } from "@/components/admin/erp/InventoryManager";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  const staff = await requirePerm("inventory.view");
  return (
    <>
      <PageTitle title="المخزون" subtitle="أرصدة الأصناف، حركة المخزون، والجرد. أي تغيير في الرصيد يُسجَّل كحركة ولا يمكن حذفها." />
      <InventoryManager canAdjust={staffCan(staff, "inventory.adjust")} canCost={staffCan(staff, "inventory.cost")} />
    </>
  );
}
