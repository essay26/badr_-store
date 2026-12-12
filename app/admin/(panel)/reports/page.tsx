import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { ReportsView } from "@/components/admin/erp/ReportsView";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const s = await requirePerm("reports.view");
  return (
    <>
      <PageTitle title="التقارير" subtitle="اختر الفترة لعرض المبيعات والمشتريات والمصروفات والأرباح." />
      <ReportsView
        canFinancial={staffCan(s, "reports.financial")}
        canCost={staffCan(s, "inventory.cost") || staffCan(s, "finance.view")}
        canCustomerBal={staffCan(s, "customers.balances")}
        canSupplierBal={staffCan(s, "suppliers.balances")}
        canPurchases={staffCan(s, "suppliers.view")}
        canExpenses={staffCan(s, "expenses.view")}
      />
    </>
  );
}
