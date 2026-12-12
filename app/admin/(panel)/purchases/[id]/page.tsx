import { notFound } from "next/navigation";
import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { PurchaseDetail } from "@/components/admin/erp/PurchaseDetail";

export const dynamic = "force-dynamic";

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requirePerm("suppliers.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return (
    <>
      <PageTitle title="تفاصيل فاتورة الشراء" />
      <PurchaseDetail id={id} canCancel={staffCan(s, "suppliers.edit")} />
    </>
  );
}
