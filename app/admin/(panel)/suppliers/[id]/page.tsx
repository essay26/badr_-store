import { notFound } from "next/navigation";
import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { SupplierDetail } from "@/components/admin/erp/SupplierDetail";

export const dynamic = "force-dynamic";

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requirePerm("suppliers.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return (
    <>
      <PageTitle title="حساب مورد" />
      <SupplierDetail id={id} canPay={staffCan(s, "purchases.create")} canBalances={staffCan(s, "suppliers.balances")} canCreatePurchase={staffCan(s, "purchases.create")} />
    </>
  );
}
