import { OrdersManager } from "@/components/admin/OrdersManager";
import { PageTitle } from "@/components/admin/ui";

export default function AdminOrdersPage() {
  return (
    <>
      <PageTitle title="الطلبات" subtitle="كل الطلبات الواردة من المتجر. اضغط على رقم الطلب لعرض التفاصيل وتغيير الحالة." />
      <OrdersManager />
    </>
  );
}
