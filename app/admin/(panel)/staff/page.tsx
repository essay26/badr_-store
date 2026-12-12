import { requireOwner } from "@/lib/admin/staff";
import { PageTitle } from "@/components/admin/ui";
import { StaffManager } from "@/components/admin/erp/StaffManager";

export const dynamic = "force-dynamic";

export default async function AdminStaffPage() {
  const me = await requireOwner();
  return (
    <>
      <PageTitle title="الموظفون والصلاحيات" subtitle="أضف موظفين، وحدّد دور كل واحد وما يستطيع رؤيته أو فعله. حساب المالك محمي ولا يُعدَّل من هنا." />
      <StaffManager myUserId={me.userId} />
    </>
  );
}
