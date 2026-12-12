"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { methodLabel } from "@/lib/admin/labels";
import { rpc } from "@/lib/admin/rpc";
import { formatDate, formatNumber, formatPrice } from "@/lib/format";
import { Card, NoticeBar, useNotice } from "../ui";
import { DataState, TableWrap, td, th } from "../DataState";
import { Pill, payState } from "./PurchaseShared";

type P = {
  id: string; purchase_no: number; purchase_date: string; supplier_invoice_no: string | null; subtotal: number; discount: number; extra_costs: number;
  total: number; paid_amount: number; status: string; notes: string | null; created_by_name: string | null; created_at: string; cancelled_at: string | null; cancel_reason: string | null;
  supplier_id: string; suppliers: { name: string } | null;
};
type Item = { id: string; variant_name: string; quantity: number; unit_cost: number; line_total: number };
type Pay = { id: string; amount: number; method: string; paid_at: string; notes: string | null };

export function PurchaseDetail({ id, canCancel }: { id: string; canCancel: boolean }) {
  const [p, setP] = useState<P | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [pays, setPays] = useState<Pay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, show] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const db = getBrowserSupabase();
    const [a, b, c] = await Promise.all([
      db.from("purchases").select("id, purchase_no, purchase_date, supplier_invoice_no, subtotal, discount, extra_costs, total, paid_amount, status, notes, created_by_name, created_at, cancelled_at, cancel_reason, supplier_id, suppliers(name)").eq("id", id).maybeSingle(),
      db.from("purchase_items").select("id, variant_name, quantity, unit_cost, line_total").eq("purchase_id", id),
      db.from("supplier_payments").select("id, amount, method, paid_at, notes").eq("purchase_id", id).order("paid_at"),
    ]);
    if (a.error) setError(friendlyError(a.error));
    else if (!a.data) setError("الفاتورة غير موجودة.");
    else setP(a.data as unknown as P);
    setItems((b.data ?? []) as Item[]);
    setPays((c.data ?? []) as Pay[]);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function cancel() {
    if (reason.trim().length < 2) return show("err", "اكتب سبب الإلغاء.");
    if (!window.confirm("سيتم إلغاء الفاتورة وخصم كمياتها من المخزون. لا يمكن التراجع. هل أنت متأكد؟")) return;
    setBusy(true);
    const r = await rpc("cancel_purchase", { p_id: id, p_reason: reason.trim() });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    show("ok", "تم إلغاء الفاتورة.");
    setReason("");
    load();
  }

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <DataState loading={loading} error={error} onRetry={load}>
        {p && (
          <>
            <Card title={`فاتورة شراء #${p.purchase_no}`}>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-olive-800/70">المورد</dt><dd><Link className="underline" href={`/admin/suppliers/${p.supplier_id}`}>{p.suppliers?.name ?? "—"}</Link></dd></div>
                <div><dt className="text-olive-800/70">التاريخ</dt><dd>{p.purchase_date}</dd></div>
                <div><dt className="text-olive-800/70">فاتورة المورد</dt><dd>{p.supplier_invoice_no || "—"}</dd></div>
                <div><dt className="text-olive-800/70">الحالة</dt><dd><Pill {...payState(Number(p.total), Number(p.paid_amount), p.status)} /></dd></div>
                <div><dt className="text-olive-800/70">سجلها</dt><dd>{p.created_by_name || "—"} ({formatDate(p.created_at)})</dd></div>
                {p.notes && <div><dt className="text-olive-800/70">ملاحظات</dt><dd>{p.notes}</dd></div>}
                {p.status === "cancelled" && (
                  <div className="sm:col-span-3 rounded-xl bg-red-50 p-3 text-red-800">
                    ملغاة {p.cancelled_at ? formatDate(p.cancelled_at) : ""} - السبب: {p.cancel_reason}
                  </div>
                )}
              </dl>
            </Card>

            <Card title="الأصناف">
              <TableWrap>
                <thead><tr><th className={th}>الصنف</th><th className={th}>الكمية</th><th className={th}>سعر الوحدة</th><th className={th}>الإجمالي</th></tr></thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id}>
                      <td className={td}>{i.variant_name}</td>
                      <td className={td}>{formatNumber(i.quantity)}</td>
                      <td className={td}>{formatPrice(i.unit_cost)}</td>
                      <td className={td}>{formatPrice(i.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
              <dl className="mt-4 grid gap-1 text-sm sm:max-w-xs">
                <div className="flex justify-between"><dt>إجمالي الأصناف</dt><dd>{formatPrice(p.subtotal)}</dd></div>
                <div className="flex justify-between"><dt>خصم</dt><dd>{formatPrice(p.discount)}</dd></div>
                <div className="flex justify-between"><dt>مصاريف إضافية</dt><dd>{formatPrice(p.extra_costs)}</dd></div>
                <div className="flex justify-between font-medium"><dt>الإجمالي</dt><dd>{formatPrice(p.total)}</dd></div>
                <div className="flex justify-between"><dt>المدفوع</dt><dd>{formatPrice(p.paid_amount)}</dd></div>
                {p.status !== "cancelled" && <div className="flex justify-between text-red-700"><dt>المتبقي</dt><dd>{formatPrice(Number(p.total) - Number(p.paid_amount))}</dd></div>}
              </dl>
            </Card>

            <Card title="الدفعات على الفاتورة">
              {pays.length === 0 ? (
                <p className="text-olive-800/70">لا توجد دفعات.</p>
              ) : (
                <TableWrap>
                  <thead><tr><th className={th}>التاريخ</th><th className={th}>المبلغ</th><th className={th}>الطريقة</th><th className={th}>ملاحظات</th></tr></thead>
                  <tbody>
                    {pays.map((x) => (
                      <tr key={x.id}><td className={td}>{formatDate(x.paid_at)}</td><td className={td}>{formatPrice(x.amount)}</td><td className={td}>{methodLabel(x.method)}</td><td className={td}>{x.notes || "—"}</td></tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
              <p className="mt-3 text-sm text-olive-800/70">لتسجيل دفعة جديدة استخدم صفحة المورد.</p>
            </Card>

            {canCancel && p.status === "received" && (
              <Card title="إلغاء الفاتورة">
                <p className="mb-3 text-sm text-olive-800/75">يعيد خصم الكميات من المخزون ويلغي المستحق للمورد. الدفعات المسجلة تبقى في حساب المورد.</p>
                <div className="flex flex-wrap gap-3">
                  <input className="field max-w-sm" placeholder="سبب الإلغاء" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <button className="btn btn-danger" disabled={busy} onClick={cancel}>{busy ? "جارٍ الإلغاء…" : "إلغاء الفاتورة"}</button>
                </div>
              </Card>
            )}
          </>
        )}
      </DataState>
    </div>
  );
}
