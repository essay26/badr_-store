import { getSettings } from "@/lib/data";
import { CartProvider } from "@/components/store/CartProvider";
import { Header } from "@/components/store/Header";
import { Footer } from "@/components/store/Footer";
import { WhatsAppFloat } from "@/components/store/WhatsAppFloat";

export const dynamic = "force-dynamic";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  return (
    <CartProvider>
      <div className="flex min-h-screen flex-col">
        {settings.announcement_ar && (
          <div className="bg-olive-900 px-4 py-2 text-center text-sm text-cream">{settings.announcement_ar}</div>
        )}
        <Header settings={settings} />
        <main className="flex-1">{children}</main>
        <Footer settings={settings} />
        <WhatsAppFloat number={settings.whatsapp_number} />
      </div>
    </CartProvider>
  );
}
