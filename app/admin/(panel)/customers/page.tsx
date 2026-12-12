import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { CustomersList } from "@/components/admin/erp/CustomersList";

export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await requirePerm("customers.view");
  return (
    <>
      <PageTitle title="العملاء" subtitle="قائمة العملاء وأرصدتهم وكشوف حساباتهم." />
      <CustomersList canBalances={staffCan(s, "customers.balances")} canEdit={staffCan(s, "customers.edit")} />
    </>
  );
}
