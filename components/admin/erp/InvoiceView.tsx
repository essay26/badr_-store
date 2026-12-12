"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatDate, formatNumber, formatPrice, formatQty, lineName } from "@/lib/format";
import { methodLabel } from "@/lib/admin/labels";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/types";
import { DataState } from "@/components/admin/DataState";

/** Hides the admin sidebar / mobile header and page padding when printing. Use `no-print` on anything else to hide. */
export function PrintChrome() {
  return (
    <style>{`
      @media print {
        aside, div.sticky, .no-print { display: none !important; }
        [class*="lg:grid-cols"] { display: block !important; }
        main { max-width: none !important; padding: 0 !important; }
        body { background: #fff !important; }
        .print-sheet { border: 0 !important; box-shadow: none !important; padding: 0 !important; background: #fff !important; }
      }
    `}</style>
  );
}

type Order = {
  id: string;
  order_code: string;
  invoice_no: number | null;
  created_at: string;
  billed_at: string | null;
  customer_name: string;
  phone: string;
  governorate_name: string;
  area_name: string;
  address: string;
  notes: string | null;
  subtotal: number;
  discount_amount: number;
  delivery_fee: number | null;
  total: number;
  paid_amount: number;
  returned_amount: number;
  payment_method: string | null;
  status: OrderStatus;
  order_items: { id: string; product_name: string; variant_label: string | null; unit_ar: string | null; unit_price: number; quantity: number; line_total: number }[];
};

export function InvoiceView({ id }: { id: string }) {
  const [o, setO] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error: e } = await getBrowserSupabase()
        .from("orders")
        .select(
          "id, order_code, invoice_no, created_at, billed_at, customer_name, phone, governorate_name, area_name, address, notes, subtotal, discount_amount, delivery_fee, total, paid_amount, returned_amount, payment_method, status, order_items(id, product_name, variant_label, unit_ar, unit_price, quantity, line_total)"
        )
        .eq("id", id)
        .maybeSingle();
      if (e) setError(friendlyError(e));
      else if (!data) setError("الطلب غير موجود.");
      else setO(data as unknown as Order);
      setLoading(false);
    })();
  }, [id]);

  const remaining = o ? Number(o.total) - Number(o.returned_amount) - Number(o.paid_amount) : 0;

  return (
    <div>
      <PrintChrome />
      <div className="no-print mb-5 flex flex-wrap gap-3">
        <Link href="/admin/sales" className="btn btn-outline">← المبيعات</Link>
        {o && <button type="button" className="btn btn-primary" onClick={() => window.print()}>طباعة الفاتورة</button>}
      </div>
      <DataState loading={loading} error={error}>
        {o && (
          <div className="print-sheet mx-auto max-w-3xl rounded-2xl border border-beige-200 bg-white p-6 text-olive-950 sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-beige-300 pb-5">
              <div>
                <h1 className="font-display text-4xl">بدر | BADR</h1>
                <p className="text-sm text-olive-800/70">زيت الزيتون والمنتجات الطبيعية</p>
              </div>
              <div className="text-sm leading-7">
                <p className="text-xl font-bold">فاتورة {o.invoice_no ? `رقم ${o.invoice_no}` : "(مبدئية)"}</p>
                <p>التاريخ: {formatDate(o.billed_at ?? o.created_at)}</p>
                <p>رقم الطلب: <span className="ltr inline-block">{o.order_code}</span></p>
                {o.status === "cancelled" && <p className="font-bold text-red-700">ملغية</p>}
                {o.status !== "cancelled" && !o.invoice_no && <p className="text-xs">الحالة: {ORDER_STATUS_LABELS[o.status]}</p>}
              </div>
            </div>

            <div className="mt-5 text-sm leading-7">
              <p><b>العميل:</b> {o.customer_name}</p>
              <p><b>الهاتف:</b> <span className="ltr inline-block">{o.phone}</span></p>
              <p><b>العنوان:</b> {[o.governorate_name, o.area_name, o.address].filter((x) => x && x !== "—").join("، ") || "—"}</p>
            </div>

            <table className="mt-6 w-full text-sm">
              <thead>
                <tr className="border-b border-olive-900/30 text-start">
                  <th className="py-2 text-start">الصنف</th>
                  <th className="py-2 text-start">الكمية</th>
                  <th className="py-2 text-start">السعر</th>
                  <th className="py-2 text-start">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {o.order_items.map((it) => (
                  <tr key={it.id} className="border-b border-beige-200">
                    <td className="py-2">{lineName(it.product_name, it.variant_label)}</td>
                    <td className="py-2">{formatQty(Number(it.quantity), it.unit_ar)}</td>
                    <td className="py-2">{formatPrice(it.unit_price)}</td>
                    <td className="py-2">{formatPrice(it.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className="ms-auto mt-6 w-full max-w-xs space-y-1 text-sm">
              <Row k="المجموع" v={formatPrice(o.subtotal)} />
              {Number(o.discount_amount) > 0 && <Row k="الخصم" v={`- ${formatPrice(o.discount_amount)}`} />}
              <Row k="رسوم التوصيل" v={o.delivery_fee === null ? "تُحدد لاحقًا" : formatPrice(o.delivery_fee)} />
              <Row k="الإجمالي" v={formatPrice(o.total)} strong />
              {Number(o.returned_amount) > 0 && <Row k="المرتجعات" v={`- ${formatPrice(o.returned_amount)}`} />}
              <Row k="المدفوع" v={formatPrice(o.paid_amount)} />
              <Row k="المتبقي" v={formatPrice(Math.max(remaining, 0))} strong />
              {o.payment_method && <Row k="طريقة الدفع" v={methodLabel(o.payment_method)} />}
            </dl>

            {o.notes && <p className="mt-6 text-sm"><b>ملاحظات:</b> {o.notes}</p>}
            <p className="mt-10 border-t border-beige-300 pt-4 text-center text-xs text-olive-800/70">شكرًا لتعاملكم مع بدر | BADR — عدد الأصناف: {formatNumber(o.order_items.length)}</p>
          </div>
        )}
      </DataState>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-olive-900/30 pt-1 text-base font-bold" : ""}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
