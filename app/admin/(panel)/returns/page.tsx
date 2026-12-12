import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { ReturnsManager } from "@/components/admin/erp/ReturnsManager";

export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await requirePerm("sales.view");
  return (
    <>
      <PageTitle title="المرتجعات" subtitle="سجّل مرتجعات الطلبات وأعد المنتجات للمخزون عند الحاجة." />
      <ReturnsManager canReturn={staffCan(s, "sales.cancel")} canRefund={staffCan(s, "payments.record")} />
    </>
  );
}
