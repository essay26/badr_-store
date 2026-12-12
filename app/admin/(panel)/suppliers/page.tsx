import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { SupplierList } from "@/components/admin/erp/SupplierList";

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  const s = await requirePerm("suppliers.view");
  return (
    <>
      <PageTitle title="الموردون" subtitle="بيانات الموردين وأرصدتهم." />
      <SupplierList canEdit={staffCan(s, "suppliers.edit")} canBalances={staffCan(s, "suppliers.balances")} />
    </>
  );
}
