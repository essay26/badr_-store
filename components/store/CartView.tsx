"use client";

import Link from "next/link";
import { useEffect } from "react";
import { formatNumber, formatPrice, lineName } from "@/lib/format";
import { useCart } from "./CartProvider";
import { ImagePlaceholder } from "./Brand";
import { MinusIcon, PlusIcon, TrashIcon } from "./icons";

export function CartView() {
  const { ready, lines, subtotal, setQty, remove, refresh } = useCart();

  useEffect(() => {
    if (ready) void refresh();
  }, [ready, refresh]);

  if (!ready) return <div className="py-24 text-center text-olive-800/60">جارٍ تحميل السلة…</div>;

  if (lines.length === 0) {
    return (
      <div className="rounded-[28px] border border-dashed border-beige-300 py-24 text-center">
        <p className="text-2xl text-olive-900">السلة فارغة</p>
        <p className="mt-2 text-olive-800/70">أضف منتجاتك لتبدأ الطلب.</p>
        <Link href="/products" className="btn btn-primary mt-8">
          تصفح المنتجات
        </Link>
      </div>
    );
  }

  const hasUnavailable = lines.some((l) => !l.available);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_380px] lg:items-start">
      <ul className="divide-y divide-beige-200 rounded-[24px] border border-beige-200 bg-cream-50">
        {lines.map((l) => (
          <li key={l.variantId} className={`flex gap-4 p-4 sm:gap-6 sm:p-6 ${l.available ? "" : "opacity-60"}`}>
            <Link href={`/products/${encodeURIComponent(l.slug)}`} className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-beige-100 sm:h-28 sm:w-28">
              {l.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.image} alt={l.name} className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <ImagePlaceholder />
              )}
            </Link>
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-xl leading-snug">{lineName(l.name, l.label)}</h3>
                  <p className="text-sm text-olive-800/70">
                    {formatPrice(l.price)}
                    {l.unit ? ` / ${l.unit}` : ""}
                  </p>
                  {!l.available && <p className="mt-1 text-sm font-medium text-red-700">هذا المنتج لم يعد متاحًا — احذفه من السلة.</p>}
                </div>
                <button type="button" onClick={() => remove(l.variantId)} className="rounded-full p-2 text-olive-800/60 transition hover:bg-red-50 hover:text-red-700" aria-label={`حذف ${lineName(l.name, l.label)}`}>
                  <TrashIcon />
                </button>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center rounded-full border border-beige-300 bg-cream-100">
                  <button type="button" disabled={!l.available || l.qty <= l.min} onClick={() => setQty(l.variantId, l.qty - l.step)} className="p-2.5 text-olive-800 hover:text-gold-600 disabled:opacity-30" aria-label="تقليل الكمية">
                    <MinusIcon />
                  </button>
                  <span className="min-w-14 text-center font-medium tabular-nums">
                    {formatNumber(l.qty)}
                    {l.unit ? ` ${l.unit}` : ""}
                  </span>
                  <button type="button" disabled={!l.available || (l.max != null && l.qty >= l.max)} onClick={() => setQty(l.variantId, l.qty + l.step)} className="p-2.5 text-olive-800 hover:text-gold-600 disabled:opacity-30" aria-label="زيادة الكمية">
                    <PlusIcon />
                  </button>
                </div>
                <strong className="text-lg text-olive-900">{formatPrice(l.price * l.qty)}</strong>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <aside className="rounded-[24px] bg-olive-900 p-7 text-cream lg:sticky lg:top-28">
        <h2 className="mb-6 text-2xl text-cream">ملخص الطلب</h2>
        <dl className="space-y-3 text-[15px]">
          <div className="flex justify-between">
            <dt className="text-cream/75">المجموع الفرعي</dt>
            <dd className="font-medium">{formatPrice(subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-cream/75">رسوم التوصيل</dt>
            <dd className="text-cream/75">تُحسب في الخطوة التالية</dd>
          </div>
        </dl>
        <div className="my-5 h-px bg-cream/15" />
        <div className="flex items-baseline justify-between">
          <span className="text-lg">الإجمالي</span>
          <span className="text-2xl font-bold text-gold-300">{formatPrice(subtotal)}</span>
        </div>
        {hasUnavailable ? (
          <p className="mt-6 rounded-xl bg-red-950/40 p-3 text-sm text-red-100">احذف المنتجات غير المتاحة لمتابعة الطلب.</p>
        ) : (
          <Link href="/checkout" className="btn btn-gold mt-6 w-full py-4 text-base">
            إتمام الطلب
          </Link>
        )}
        <Link href="/products" className="mt-4 block text-center text-sm text-cream/70 hover:text-gold-300">
          متابعة التسوق
        </Link>
      </aside>
    </div>
  );
}
