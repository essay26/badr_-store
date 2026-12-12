import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { SaleForm } from "@/components/admin/erp/SaleForm";

export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await requirePerm("sales.create");
  return (
    <>
      <PageTitle title="بيع جديد" subtitle="سجّل عملية بيع لعميل جديد أو حالي." />
      <SaleForm canPay={staffCan(s, "payments.record")} />
    </>
  );
}
