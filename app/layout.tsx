import type { Metadata, Viewport } from "next";
import { Amiri, Tajawal, Cormorant_Garamond } from "next/font/google";
import { getSettings } from "@/lib/data";
import "./globals.css";

const amiri = Amiri({ subsets: ["arabic", "latin"], weight: ["400", "700"], variable: "--font-amiri", display: "swap" });
const tajawal = Tajawal({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "700", "800"],
  variable: "--font-tajawal",
  display: "swap",
});
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cormorant", display: "swap" });

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  const title = s.seo_title || `${s.brand_name_ar} | ${s.brand_name_en}`;
  const description = s.seo_description || "منتجات طبيعية مختارة بعناية لتصل إليك بأفضل جودة.";
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  return {
    metadataBase: site ? new URL(site) : undefined,
    title: { default: title, template: `%s | ${s.brand_name_ar}` },
    description,
    icons: s.logo_url ? { icon: s.logo_url } : undefined,
    openGraph: { title, description, locale: "ar_EG", type: "website", images: s.logo_url ? [s.logo_url] : undefined },
  };
}

export const viewport: Viewport = { themeColor: "#1f2713", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${amiri.variable} ${tajawal.variable} ${cormorant.variable}`}>
      <body>{children}</body>
    </html>
  );
}
