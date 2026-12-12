import { requirePerm, staffCan } from "@/lib/admin/staff";
import { CustomerDetail } from "@/components/admin/erp/CustomerDetail";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const s = await requirePerm("customers.view");
  const { id } = await params;
  return (
    <CustomerDetail
      id={id}
      canBalances={staffCan(s, "customers.balances")}
      canEdit={staffCan(s, "customers.edit")}
      canPay={staffCan(s, "payments.record")}
    />
  );
}
