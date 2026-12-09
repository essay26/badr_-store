import Link from "next/link";
import type { Settings } from "@/lib/types";
import { toLocalPhone, safeHref } from "@/lib/format";
import { whatsappLink } from "@/lib/whatsapp";
import { Logo } from "./Brand";
import { ClockIcon, FacebookIcon, InstagramIcon, MailIcon, PhoneIcon, PinIcon, TikTokIcon, WhatsAppIcon } from "./icons";

export function ContactList({ s, tone = "light" }: { s: Settings; tone?: "light" | "dark" }) {
  const row = tone === "light" ? "text-cream/85 hover:text-gold-300" : "text-olive-900 hover:text-gold-600";
  const icon = tone === "light" ? "text-gold-300" : "text-gold-600";
  const wa = toLocalPhone(s.whatsapp_number);
  return (
    <ul className="space-y-3.5 text-[15px]">
      {wa && (
        <li>
          <a href={whatsappLink(s.whatsapp_number)} target="_blank" rel="noopener noreferrer" className={`flex items-center gap-3 ${row}`}>
            <WhatsAppIcon className={`h-5 w-5 ${icon}`} />
            <span>واتساب: </span>
            <span className="ltr">{wa}</span>
          </a>
        </li>
      )}
      {s.phone && (
        <li>
          <a href={`tel:${s.phone.replace(/\s/g, "")}`} className={`flex items-center gap-3 ${row}`}>
            <PhoneIcon className={icon} />
            <span className="ltr">{s.phone}</span>
          </a>
        </li>
      )}
      {s.email && (
        <li>
          <a href={`mailto:${s.email}`} className={`flex items-center gap-3 ${row}`}>
            <MailIcon className={icon} />
            <span className="ltr">{s.email}</span>
          </a>
        </li>
      )}
      {s.address_ar && (
        <li className={`flex items-start gap-3 ${tone === "light" ? "text-cream/85" : "text-olive-900"}`}>
          <PinIcon className={`mt-0.5 shrink-0 ${icon}`} />
          <span>{s.address_ar}</span>
        </li>
      )}
      {s.working_hours_ar && (
        <li className={`flex items-start gap-3 ${tone === "light" ? "text-cream/85" : "text-olive-900"}`}>
          <ClockIcon className={`mt-0.5 shrink-0 ${icon}`} />
          <span>{s.working_hours_ar}</span>
        </li>
      )}
    </ul>
  );
}

export function SocialLinks({ s }: { s: Settings }) {
  const items = [
    { url: s.instagram_url, label: "إنستغرام", Icon: InstagramIcon },
    { url: s.facebook_url, label: "فيسبوك", Icon: FacebookIcon },
    { url: s.tiktok_url, label: "تيك توك", Icon: TikTokIcon },
  ].filter((i) => i.url);
  if (items.length === 0) return null;
  return (
    <div className="flex gap-3">
      {items.map(({ url, label, Icon }) => (
        <a
          key={label}
          href={safeHref(url)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          className="rounded-full border border-cream/20 p-2.5 text-cream/85 transition hover:border-gold-300 hover:text-gold-300"
        >
          <Icon />
        </a>
      ))}
    </div>
  );
}

export function Footer({ settings }: { settings: Settings }) {
  return (
    <footer className="mt-auto bg-olive-950 text-cream">
      <div className="rule-gold" />
      <div className="container-x grid gap-12 py-16 md:grid-cols-[1.3fr_1fr_1.2fr]">
        <div className="space-y-5">
          <Logo settings={settings} tone="light" size="lg" />
          <p className="max-w-sm text-[15px] leading-8 text-cream/75">{settings.footer_note_ar || "منتجات طبيعية مختارة بعناية لتصل إليك بأفضل جودة."}</p>
          <SocialLinks s={settings} />
        </div>

        <nav aria-label="روابط التذييل">
          <h3 className="mb-5 font-display text-xl text-gold-300">روابط سريعة</h3>
          <ul className="space-y-3 text-[15px]">
            {[
              ["/", "الرئيسية"],
              ["/products", "كل المنتجات"],
              ["/cart", "السلة"],
              ["/#about", "عن بدر"],
            ].map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="text-cream/80 hover:text-gold-300">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h3 className="mb-5 font-display text-xl text-gold-300">تواصل معنا</h3>
          <ContactList s={settings} />
        </div>
      </div>
      <div className="border-t border-cream/10 py-5 text-center text-sm text-cream/55">
        © {new Date().getFullYear()} {settings.brand_name_ar} | {settings.brand_name_en}. جميع الحقوق محفوظة.
      </div>
    </footer>
  );
}
