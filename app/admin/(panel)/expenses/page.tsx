import { requirePerm, staffCan } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { ExpenseManager } from "@/components/admin/erp/ExpenseManager";

export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const s = await requirePerm("expenses.view");
  return (
    <>
      <PageTitle title="المصروفات" subtitle="تسجيل المصروفات ومتابعتها حسب البند." />
      <ExpenseManager canCreate={staffCan(s, "expenses.create")} canManage={staffCan(s, "expenses.manage")} />
    </>
  );
}
