import type { Metadata } from "next";
import { getDeliveryZones, getSettings } from "@/lib/data";
import { CheckoutForm } from "@/components/store/CheckoutForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "إتمام الطلب" };

export default async function CheckoutPage() {
  const [zones, settings] = await Promise.all([getDeliveryZones(), getSettings()]);
  return (
    <div className="container-x py-12 sm:py-16">
      <h1 className="mb-10 text-4xl sm:text-5xl">إتمام الطلب</h1>
      <CheckoutForm zones={zones} whatsappNumber={settings.whatsapp_number} />
    </div>
  );
}
