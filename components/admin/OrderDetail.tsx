"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatDate, formatPrice, formatQty, lineName } from "@/lib/format";
import { whatsappLink } from "@/lib/whatsapp";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type Order, type OrderStatus } from "@/lib/types";
import { Card, ConfirmButton, NoticeBar, StatusBadge, useNotice } from "./ui";

export function OrderDetail({ order }: { order: Order }) {
  const router = useRouter();
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [notes, setNotes] = useState(order.admin_notes ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, show] = useNotice();

  async function save(patch: Partial<Pick<Order, "status" | "admin_notes">>, okText: string) {
    setBusy(true);
    const { error } = await getBrowserSupabase().from("orders").update(patch).eq("id", order.id);
    setBusy(false);
    if (error) return show("err", friendlyError(error));
    show("ok", okText);
    router.refresh();
  }

  async function remove() {
    setBusy(true);
    const { error } = await getBrowserSupabase().from("orders").delete().eq("id", order.id);
    if (error) {
      setBusy(false);
      return show("err", friendlyError(error));
    }
    router.replace("/admin/orders");
    router.refresh();
  }

  const customerWa = whatsappLink(
    order.phone,
    `مرحبًا ${order.customer_name}، بخصوص طلبك رقم ${order.order_code} من بدر.`,
  );

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <h1 className="ltr text-3xl sm:text-4xl">{order.order_code}</h1>
          <StatusBadge status={order.status} />
        </div>
        <Link href="/admin/orders" className="text-sm text-olive-800 hover:text-gold-600">العودة إلى الطلبات</Link>
      </div>
      <p className="text-sm text-olive-800/70">تاريخ الطلب: {formatDate(order.created_at)}</p>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="space-y-6">
          <Card title="المنتجات">
            <ul className="divide-y divide-beige-200">
              {(order.order_items ?? []).map((it) => (
                <li key={it.id} className="flex justify-between gap-4 py-3">
                  <span>
                    {lineName(it.product_name, it.variant_label)}
                    <span className="text-olive-800/60"> × {formatQty(it.quantity, it.unit_ar)} ({formatPrice(it.unit_price)})</span>
                  </span>
                  <span className="font-medium">{formatPrice(it.line_total)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-2 border-t border-beige-200 pt-4">
              <div className="flex justify-between"><dt className="text-olive-800/70">المجموع الفرعي</dt><dd>{formatPrice(order.subtotal)}</dd></div>
              {order.discount_amount > 0 && (
                <div className="flex justify-between"><dt className="text-olive-800/70">الخصم{order.discount_label ? ` (${order.discount_label})` : ""}{order.coupon_code ? ` — ${order.coupon_code}` : ""}</dt><dd>-{formatPrice(order.discount_amount)}</dd></div>
              )}
              <div className="flex justify-between"><dt className="text-olive-800/70">رسوم التوصيل</dt><dd>{order.delivery_fee === null ? "لم تُحدد — أكدها مع العميل" : formatPrice(order.delivery_fee)}</dd></div>
              <div className="flex justify-between border-t border-beige-200 pt-3 text-xl font-bold text-olive-900"><dt>الإجمالي</dt><dd>{formatPrice(order.total)}</dd></div>
            </dl>
          </Card>

          <Card title="بيانات العميل">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className="text-sm text-olive-800/60">الاسم</dt><dd className="font-medium">{order.customer_name}</dd></div>
              <div><dt className="text-sm text-olive-800/60">الهاتف</dt><dd className="ltr text-end font-medium">{order.phone}</dd></div>
              <div><dt className="text-sm text-olive-800/60">المحافظة / المنطقة</dt><dd className="font-medium">{order.governorate_name}، {order.area_name}</dd></div>
              <div className="sm:col-span-2"><dt className="text-sm text-olive-800/60">العنوان</dt><dd className="font-medium">{order.address}</dd></div>
              {order.notes && <div className="sm:col-span-2"><dt className="text-sm text-olive-800/60">ملاحظات العميل</dt><dd>{order.notes}</dd></div>}
            </dl>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href={customerWa} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">مراسلة العميل على واتساب</a>
              <a href={`tel:${order.phone}`} className="btn btn-outline btn-sm">اتصال</a>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="حالة الطلب">
            <select className="field" value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)} aria-label="حالة الطلب">
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
              ))}
            </select>
            <button className="btn btn-primary mt-3 w-full" disabled={busy || status === order.status} onClick={() => save({ status }, "تم تحديث الحالة")}>
              حفظ الحالة
            </button>
          </Card>

          <Card title="ملاحظات داخلية">
            <textarea className="field min-h-28" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="لا تظهر للعميل" maxLength={1000} />
            <button className="btn btn-outline mt-3 w-full" disabled={busy || notes === (order.admin_notes ?? "")} onClick={() => save({ admin_notes: notes.trim() || null }, "تم حفظ الملاحظات")}>
              حفظ الملاحظات
            </button>
          </Card>

          <ConfirmButton onConfirm={remove} disabled={busy} message="سيتم حذف الطلب نهائيًا. هل أنت متأكد؟" className="btn btn-danger btn-sm w-full">
            حذف الطلب
          </ConfirmButton>
        </div>
      </div>
    </div>
  );
}
