"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { CloseIcon, MenuIcon } from "@/components/store/icons";
import { NAV_GROUPS, canSee } from "@/lib/admin/nav";
import { ROLE_LABELS } from "@/lib/admin/labels";

export function SignOutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await getBrowserSupabase().auth.signOut();
        router.replace("/admin/login");
        router.refresh();
      }}
    >
      تسجيل الخروج
    </button>
  );
}

export function AdminShell({ email, name, role = "owner", permissions = [], children }: { email: string; name?: string | null; role?: string; permissions?: string[]; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const nav = (
    <nav aria-label="لوحة التحكم" className="flex flex-col gap-4">
      {NAV_GROUPS.map((g) => {
        const items = g.items.filter((n) => canSee(n, role, permissions));
        if (items.length === 0) return null;
        return (
          <div key={g.title} className="flex flex-col gap-1">
            <p className="px-4 pb-1 text-xs text-cream/45">{g.title}</p>
            {items.map((n) => {
              const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`rounded-xl px-4 py-2 text-[15px] transition ${active ? "bg-gold text-olive-950 font-medium" : "text-cream/80 hover:bg-olive-800 hover:text-cream"}`}
                >
                  {n.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="hidden bg-olive-950 p-5 text-cream lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:gap-6 lg:overflow-y-auto">
        <div className="flex items-center gap-3 px-2 pt-2">
          <span className="h-8 w-8 rounded-full bg-gradient-to-br from-gold-300 to-gold-600" aria-hidden />
          <span className="font-display text-2xl">بدر | BADR</span>
        </div>
        {nav}
        <div className="mt-auto space-y-3 border-t border-cream/10 pt-5 text-sm">
          <Link href="/" target="_blank" className="block text-cream/75 hover:text-gold-300">عرض المتجر ↗</Link>
          <p className="truncate text-xs text-cream/60">{name ? `${name} — ` : ""}{ROLE_LABELS[role] ?? role}</p>
          <p className="ltr truncate text-xs text-cream/45">{email}</p>
          <SignOutButton className="text-cream/75 hover:text-gold-300" />
        </div>
      </aside>

      <div className="min-w-0">
        <div className="sticky top-0 z-40 flex items-center justify-between border-b border-beige-200 bg-cream-100/95 px-4 py-3 backdrop-blur lg:hidden">
          <span className="font-display text-xl text-olive-900">لوحة تحكم بدر</span>
          <button type="button" onClick={() => setOpen(true)} className="rounded-full p-2 text-olive-900" aria-label="فتح القائمة">
            <MenuIcon />
          </button>
        </div>
        {open && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
            <button type="button" className="absolute inset-0 bg-olive-950/60" onClick={() => setOpen(false)} aria-label="إغلاق" />
            <div className="absolute inset-y-0 start-0 w-72 max-w-[85%] overflow-y-auto bg-olive-950 p-5 text-cream animate-fade">
              <div className="mb-5 flex items-center justify-between">
                <span className="font-display text-2xl">بدر | BADR</span>
                <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق"><CloseIcon /></button>
              </div>
              {nav}
              <div className="mt-6 space-y-3 border-t border-cream/10 pt-5 text-sm">
                <Link href="/" target="_blank" className="block text-cream/75">عرض المتجر ↗</Link>
                <SignOutButton className="text-cream/75" />
              </div>
            </div>
          </div>
        )}
        <main className="mx-auto max-w-6xl p-4 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
