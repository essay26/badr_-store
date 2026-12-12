import Link from "next/link";
import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { SalesList } from "@/components/admin/erp/SalesList";

export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await requirePerm("sales.view");
  return (
    <>
      <PageTitle
        title="المبيعات والفواتير"
        subtitle="كل الطلبات: من المتجر الإلكتروني ومن الموظفين."
        actions={staffCan(s, "sales.create") ? <Link href="/admin/sales/new" className="btn btn-primary">+ بيع جديد</Link> : undefined}
      />
      <SalesList />
    </>
  );
}
