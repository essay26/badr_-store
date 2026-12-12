"use client";

import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { rpc, useIdemKey, num } from "@/lib/admin/rpc";
import { PAYMENT_METHODS } from "@/lib/admin/labels";
import { formatDate, formatPrice, lineName } from "@/lib/format";
import { DataState, TableWrap, th, td } from "@/components/admin/DataState";
import { Card, Field, NoticeBar, useNotice } from "@/components/admin/ui";

type Ret = { id: string; return_no: number; order_id: string; reason: string; credit_amount: number; refund_amount: number; created_at: string; user_name: string | null; orders: { order_code: string; customer_name: string } | { order_code: string; customer_name: string }[] | null };
type OrderOpt = { id: string; order_code: string; customer_name: string; paid_amount: number; stock_state: string };
type Item = { id: string; product_name: string; variant_label: string | null; quantity: number; unit_price: number };

export function ReturnsManager({ canReturn, canRefund }: { canReturn: boolean; canRefund: boolean }) {
  const [rets, setRets] = useState<Ret[]>([]);
  const [orders, setOrders] = useState<OrderOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, show] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const db = getBrowserSupabase();
    const [r, o] = await Promise.all([
      db.from("returns").select("id, return_no, order_id, reason, credit_amount, refund_amount, created_at, user_name, orders(order_code, customer_name)").order("created_at", { ascending: false }).limit(300),
      db.from("orders").select("id, order_code, customer_name, paid_amount, stock_state").in("status", ["confirmed", "preparing", "shipped", "delivered"]).order("created_at", { ascending: false }).limit(300),
    ]);
    if (r.error || o.error) setError(friendlyError(r.error ?? o.error));
    else {
      setRets((r.data ?? []) as unknown as Ret[]);
      setOrders((o.data ?? []) as OrderOpt[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      {canReturn && !loading && !error && (
        <ReturnForm orders={orders} canRefund={canRefund} onError={(m) => show("err", m)} onDone={() => { show("ok", "تم تسجيل المرتجع."); load(); }} />
      )}
      <DataState loading={loading} error={error} empty={rets.length === 0} emptyText="لا توجد مرتجعات." onRetry={load}>
        <TableWrap>
          <thead>
            <tr><th className={th}>رقم</th><th className={th}>التاريخ</th><th className={th}>الطلب</th><th className={th}>السبب</th><th className={th}>قيمة المرتجع</th><th className={th}>المسترد نقدًا</th><th className={th}>بواسطة</th></tr>
          </thead>
          <tbody>
            {rets.map((r) => {
              const o = Array.isArray(r.orders) ? r.orders[0] : r.orders;
              return (
                <tr key={r.id}>
                  <td className={td}>{r.return_no}</td>
                  <td className={td}>{formatDate(r.created_at)}</td>
                  <td className={td}>{o ? <><span className="ltr inline-block">{o.order_code}</span> — {o.customer_name}</> : "—"}</td>
                  <td className={td}>{r.reason}</td>
                  <td className={td}>{formatPrice(r.credit_amount)}</td>
                  <td className={td}>{formatPrice(r.refund_amount)}</td>
                  <td className={td}>{r.user_name ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </DataState>
    </div>
  );
}

function ReturnForm({ orders, canRefund, onDone, onError }: { orders: OrderOpt[]; canRefund: boolean; onDone: () => void; onError: (m: string) => void }) {
  const [oq, setOq] = useState("");
  const [orderId, setOrderId] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [done, setDone] = useState<Record<string, number>>({});
  const [qty, setQty] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState("");
  const [method, setMethod] = useState("cash");
  const [busy, setBusy] = useState(false);
  const idem = useIdemKey();

  const order = orders.find((o) => o.id === orderId);
  const list = orders.filter((o) => !oq.trim() || o.order_code.toLowerCase().includes(oq.trim().toLowerCase()) || o.customer_name.toLowerCase().includes(oq.trim().toLowerCase())).slice(0, 100);

  async function pick(id: string) {
    setOrderId(id);
    setItems([]);
    setQty({});
    setRestock({});
    setDone({});
    if (!id) return;
    const db = getBrowserSupabase();
    const [it, ri] = await Promise.all([
      db.from("order_items").select("id, product_name, variant_label, quantity, unit_price").eq("order_id", id),
      db.from("returns").select("return_items(order_item_id, quantity)").eq("order_id", id),
    ]);
    if (it.error) return onError(friendlyError(it.error));
    setItems((it.data ?? []) as Item[]);
    const d: Record<string, number> = {};
    for (const r of (ri.data ?? []) as unknown as { return_items: { order_item_id: string; quantity: number }[] }[])
      for (const x of r.return_items ?? []) d[x.order_item_id] = (d[x.order_item_id] ?? 0) + Number(x.quantity);
    setDone(d);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !order) return;
    const chosen = items
      .map((i) => ({ order_item_id: i.id, quantity: num(qty[i.id] ?? ""), restock: !!restock[i.id], max: Number(i.quantity) - (done[i.id] ?? 0) }))
      .filter((x) => x.quantity !== null && x.quantity > 0);
    if (chosen.length === 0) return onError("حدد كمية المرتجع لصنف واحد على الأقل.");
    if (chosen.some((x) => (x.quantity as number) > x.max)) return onError("كمية المرتجع أكبر من المتاحة للإرجاع.");
    if (reason.trim().length < 2) return onError("اكتب سبب المرتجع.");
    const rf = canRefund ? num(refund) ?? 0 : 0;
    if (rf < 0 || rf > Number(order.paid_amount)) return onError("المبلغ المسترد أكبر من المدفوع على الطلب.");
    if (!window.confirm("تسجيل المرتجع؟ لا يمكن التراجع عنه.")) return;
    setBusy(true);
    const r = await rpc("record_return", {
      p_order: order.id,
      p_items: chosen.map(({ order_item_id, quantity, restock }) => ({ order_item_id, quantity, restock })),
      p_reason: reason.trim(),
      p_refund: rf,
      p_refund_method: method,
      p_idem: idem.get(),
    });
    setBusy(false);
    if (!r.ok) return onError(r.error);
    idem.reset();
    setOrderId("");
    setItems([]);
    setReason("");
    setRefund("");
    onDone();
  }

  return (
    <Card title="تسجيل مرتجع">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="بحث (رقم الطلب أو العميل)"><input className="field" value={oq} onChange={(e) => setOq(e.target.value)} /></Field>
          <Field label="الطلب">
            <select className="field" value={orderId} onChange={(e) => pick(e.target.value)}>
              <option value="">— اختر —</option>
              {list.map((o) => <option key={o.id} value={o.id}>{o.order_code} — {o.customer_name}</option>)}
            </select>
          </Field>
        </div>
        {order && (
          <>
            <TableWrap>
              <thead><tr><th className={th}>الصنف</th><th className={th}>الكمية المباعة</th><th className={th}>مرتجع سابقًا</th><th className={th}>كمية المرتجع</th><th className={th}>إعادة للمخزون</th></tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id}>
                    <td className={td}>{lineName(i.product_name, i.variant_label)}</td>
                    <td className={td}>{Number(i.quantity)}</td>
                    <td className={td}>{done[i.id] ?? 0}</td>
                    <td className={td}><input className="field w-24" inputMode="decimal" value={qty[i.id] ?? ""} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} /></td>
                    <td className={td}>{order.stock_state === "deducted" ? <input type="checkbox" checked={!!restock[i.id]} onChange={(e) => setRestock({ ...restock, [i.id]: e.target.checked })} /> : <span className="text-xs text-olive-800/60">غير متاح</span>}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="سبب المرتجع *"><input className="field" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              {canRefund && (
                <>
                  <Field label="المبلغ المسترد نقدًا" hint={`المدفوع على الطلب: ${formatPrice(order.paid_amount)}`}><input className="field" inputMode="decimal" value={refund} onChange={(e) => setRefund(e.target.value)} /></Field>
                  <Field label="طريقة الاسترداد">
                    <select className="field" value={method} onChange={(e) => setMethod(e.target.value)}>
                      {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </Field>
                </>
              )}
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "جارٍ التسجيل…" : "تسجيل المرتجع"}</button>
          </>
        )}
      </form>
    </Card>
  );
}
