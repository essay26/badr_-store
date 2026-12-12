import { requirePerm } from "@/lib/admin/staff";
import { InvoiceView } from "@/components/admin/erp/InvoiceView";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("sales.view");
  const { id } = await params;
  return <InvoiceView id={id} />;
}
