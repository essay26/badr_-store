"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatPrice, formatQty, lineName } from "@/lib/format";
import { buildOrderMessage, whatsappLink } from "@/lib/whatsapp";
import type { PlacedOrder } from "@/lib/types";
import { CheckIcon, WhatsAppIcon } from "./icons";
import { LAST_ORDER_KEY, orderMemory } from "./CheckoutForm";

export function OrderSuccess({ brand }: { brand: string }) {
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(LAST_ORDER_KEY);
      if (raw) setOrder(JSON.parse(raw));
      else if (orderMemory.current) setOrder(orderMemory.current);
    } catch {
      if (orderMemory.current) setOrder(orderMemory.current);
    }
    setLoaded(true);
  }, []);

  const link = useMemo(() => (order ? whatsappLink(order.whatsapp_number, buildOrderMessage(order, brand)) : ""), [order, brand]);

  // Open WhatsApp once, automatically. The button below stays as the fallback.
  useEffect(() => {
    if (!order || !link) return;
    let alreadyOpened = false;
    try {
      alreadyOpened = Boolean(sessionStorage.getItem(LAST_ORDER_KEY + "_opened"));
    } catch {
      /* storage blocked: still open once per page view */
    }
    if (alreadyOpened) return;
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(LAST_ORDER_KEY + "_opened", "1");
      } catch {
        /* ignore */
      }
      window.location.href = link;
    }, 1500);
    return () => clearTimeout(t);
  }, [order, link]);

  if (!loaded) return null;

  if (!order) {
    return (
      <div className="py-24 text-center">
        <p className="text-2xl text-olive-900">لا يوجد طلب لعرضه.</p>
        <Link href="/products" className="btn btn-primary mt-8">
          تصفح المنتجات
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-olive-800 text-gold-300 animate-rise">
          <CheckIcon className="h-8 w-8" />
        </span>
        <h1 className="mt-6 text-4xl sm:text-5xl">تم حفظ طلبك</h1>
        <p className="mt-3 text-lg text-olive-800">
          رقم الطلب <strong className="ltr inline-block text-olive-900">{order.order_code}</strong>
        </p>
        <p className="mx-auto mt-4 max-w-md text-olive-800/80">
          آخر خطوة: أرسل رسالة الطلب إلينا على واتساب لنؤكده معك. إن لم يفتح واتساب تلقائيًا، اضغط الزر.
        </p>
        <a href={link} className="btn btn-primary mt-7 gap-3 px-10 py-4 text-base">
          <WhatsAppIcon className="h-6 w-6" />
          أرسل الطلب عبر واتساب
        </a>
      </div>

      <section className="mt-12 rounded-[24px] border border-beige-200 bg-cream-50 p-6 sm:p-8">
        <h2 className="mb-5 text-2xl">ملخص الطلب</h2>
        <ul className="divide-y divide-beige-200">
          {order.lines.map((l) => (
            <li key={l.variant_id} className="flex justify-between gap-4 py-3">
              <span>
                {lineName(l.product_name, l.variant_label)}
                <span className="text-olive-800/60"> × {formatQty(l.quantity, l.unit_ar)}</span>
              </span>
              <span className="font-medium">{formatPrice(l.line_total)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-2 border-t border-beige-200 pt-4">
          <div className="flex justify-between"><dt className="text-olive-800/75">المجموع الفرعي</dt><dd>{formatPrice(order.subtotal)}</dd></div>
          {order.discount > 0 && <div className="flex justify-between text-gold-700"><dt>الخصم</dt><dd>-{formatPrice(order.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-olive-800/75">رسوم التوصيل</dt><dd>{order.delivery_fee === null ? "تُحدد عند التأكيد" : formatPrice(order.delivery_fee)}</dd></div>
          <div className="flex justify-between pt-2 text-xl font-bold text-olive-900"><dt>الإجمالي</dt><dd>{formatPrice(order.total)}</dd></div>
        </dl>
        <div className="mt-6 border-t border-beige-200 pt-5 text-olive-800">
          <p>{order.customer_name} — <span className="ltr inline-block">{order.phone}</span></p>
          <p className="mt-1">{[order.governorate_name, order.area_name, order.address].filter(Boolean).join("، ")}</p>
        </div>
      </section>

      <div className="mt-8 text-center">
        <Link href="/products" className="text-olive-800 underline-offset-4 hover:text-gold-600 hover:underline">
          متابعة التسوق
        </Link>
      </div>
    </div>
  );
}
