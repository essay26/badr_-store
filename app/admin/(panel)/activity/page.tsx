import { requirePerm } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { ActivityLog } from "@/components/admin/erp/ActivityLog";

export const dynamic = "force-dynamic";

export default async function AdminActivityPage() {
  await requirePerm("logs.view");
  return (
    <>
      <PageTitle title="سجل النشاط" subtitle="كل تغيير مهم في المتجر مسجّل هنا ولا يمكن تعديله أو حذفه." />
      <ActivityLog />
    </>
  );
}
