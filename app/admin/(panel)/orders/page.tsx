import { requirePerm } from "@/lib/admin/staff";
import { OrdersManager } from "@/components/admin/OrdersManager";
import { PageTitle } from "@/components/admin/ui";

export default async function AdminOrdersPage() {
  await requirePerm("sales.view");
  return (
    <>
      <PageTitle title="الطلبات" subtitle="كل الطلبات الواردة من المتجر. اضغط على رقم الطلب لعرض التفاصيل وتغيير الحالة." />
      <OrdersManager />
    </>
  );
}
