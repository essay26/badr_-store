"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { Settings } from "@/lib/types";
import { Logo } from "./Brand";
import { useCart } from "./CartProvider";
import { CartIcon, CloseIcon, MenuIcon } from "./icons";

const LINKS = [
  { href: "/", label: "الرئيسية" },
  { href: "/products", label: "المنتجات" },
  { href: "/#about", label: "عن بدر" },
  { href: "/#contact", label: "تواصل معنا" },
];

export function Header({ settings }: { settings: Pick<Settings, "brand_name_ar" | "brand_name_en" | "logo_url"> }) {
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-beige-200/80 bg-cream-100/90 backdrop-blur-md">
      <div className="container-x flex h-[72px] items-center justify-between gap-6">
        <Link href="/" aria-label="الصفحة الرئيسية">
          <Logo settings={settings} />
        </Link>

        <nav className="hidden items-center gap-9 md:flex" aria-label="التنقل الرئيسي">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`text-[15px] font-medium transition hover:text-gold-600 ${pathname === l.href ? "text-gold-600" : "text-olive-800"}`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <Link href="/cart" className="relative rounded-full p-2.5 text-olive-900 transition hover:bg-beige-100" aria-label={`السلة، ${count} منتج`}>
            <CartIcon />
            {count > 0 && (
              <span className="absolute -top-0.5 end-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[11px] font-bold text-olive-950">
                {count}
              </span>
            )}
          </Link>
          <button
            type="button"
            className="rounded-full p-2.5 text-olive-900 transition hover:bg-beige-100 md:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      <div className={`grid overflow-hidden transition-all duration-300 md:hidden ${open ? "grid-rows-[1fr] border-t border-beige-200" : "grid-rows-[0fr]"}`}>
        <nav className="min-h-0" aria-label="قائمة الجوال">
          <ul className="container-x py-3">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="block border-b border-beige-200/70 py-3.5 text-lg text-olive-900 last:border-0">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
