import { requirePerm } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { PurchaseForm } from "@/components/admin/erp/PurchaseForm";

export const dynamic = "force-dynamic";

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<{ supplier?: string }> }) {
  await requirePerm("purchases.create");
  const { supplier } = await searchParams;
  const preset = supplier && /^[0-9a-f-]{36}$/i.test(supplier) ? supplier : undefined;
  return (
    <>
      <PageTitle title="فاتورة شراء جديدة" subtitle="تسجيل مشتريات يزيد المخزون ويحدّث متوسط التكلفة." />
      <PurchaseForm presetSupplier={preset} />
    </>
  );
}
