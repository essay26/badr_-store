import type { Metadata } from "next";
import { getSettings } from "@/lib/data";
import { OrderSuccess } from "@/components/store/OrderSuccess";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تم حفظ طلبك", robots: { index: false } };

export default async function OrderSuccessPage() {
  const s = await getSettings();
  return (
    <div className="container-x py-14 sm:py-20">
      <OrderSuccess brand={`${s.brand_name_ar} | ${s.brand_name_en}`} />
    </div>
  );
}
