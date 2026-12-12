import Link from "next/link";
import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { PurchaseList } from "@/components/admin/erp/PurchaseList";

export const dynamic = "force-dynamic";

export default async function PurchasesPage() {
  const s = await requirePerm("suppliers.view");
  return (
    <>
      <PageTitle
        title="المشتريات"
        subtitle="فواتير الشراء من الموردين."
        actions={staffCan(s, "purchases.create") ? <Link href="/admin/purchases/new" className="btn btn-primary">فاتورة شراء جديدة</Link> : undefined}
      />
      <PurchaseList />
    </>
  );
}
