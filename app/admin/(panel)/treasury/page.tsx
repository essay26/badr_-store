import { requirePerm } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { TreasuryView } from "@/components/admin/erp/TreasuryView";

export const dynamic = "force-dynamic";

export default async function TreasuryPage() {
  const s = await requirePerm("finance.view");
  return (
    <>
      <PageTitle title="الخزينة" subtitle="الرصيد الحالي وحركة النقدية حسب طريقة الدفع." />
      <TreasuryView isOwner={s.role === "owner"} />
    </>
  );
}
