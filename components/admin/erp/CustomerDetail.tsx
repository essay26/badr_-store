"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { rpc, useIdemKey, num } from "@/lib/admin/rpc";
import { PAYMENT_METHODS, methodLabel } from "@/lib/admin/labels";
import { formatDate, formatPrice } from "@/lib/format";
import { DataState, TableWrap, th, td } from "@/components/admin/DataState";
import { Card, Field, NoticeBar, PageTitle, StatusBadge, useNotice } from "@/components/admin/ui";
import type { OrderStatus } from "@/lib/types";
import { CustomerForm, type CustomerRow } from "./CustomerForm";
import { PrintChrome } from "./InvoiceView";

type OrderRow = {
  id: string;
  order_code: string;
  invoice_no: number | null;
  status: OrderStatus;
  source: string;
  total: number;
  paid_amount: number;
  returned_amount: number;
  created_at: string;
};
type PayRow = { id: string; receipt_no: number; order_id: string | null; kind: "payment" | "refund"; amount: number; method: string; paid_at: string; notes: string | null; user_name: string | null };
type StmtRow = { entry_date: string | null; entry_type: string; ref: string | null; description: string; charge: number; payment: number; balance: number; order_id: string | null };

const today = () => new Date().toISOString().slice(0, 10);

export function CustomerDetail({ id, canBalances, canEdit, canPay }: { id: string; canBalances: boolean; canEdit: boolean; canPay: boolean }) {
  const [c, setC] = useState<CustomerRow | null>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [pays, setPays] = useState<PayRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [stmtKey, setStmtKey] = useState(0);
  const [notice, show] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const db = getBrowserSupabase();
    const [cu, od, pm] = await Promise.all([
      db.from("customers").select("id, full_name, phone, phone2, governorate_name, area_name, address, maps_url, notes, is_active, created_at").eq("id", id).maybeSingle(),
      db.from("orders").select("id, order_code, invoice_no, status, source, total, paid_amount, returned_amount, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(300),
      db.from("customer_payments").select("id, receipt_no, order_id, kind, amount, method, paid_at, notes, user_name").eq("customer_id", id).order("paid_at", { ascending: false }).limit(300),
    ]);
    if (cu.error) setError(friendlyError(cu.error));
    else if (!cu.data) setError("العميل غير موجود.");
    else setC(cu.data as CustomerRow);
    setOrders((od.data ?? []) as OrderRow[]);
    setPays((pm.data ?? []) as PayRow[]);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const openOrders = orders.filter((o) => o.status !== "cancelled" && Number(o.total) - Number(o.returned_amount) - Number(o.paid_amount) > 0);

  return (
    <div className="space-y-6">
      <PrintChrome />
      <NoticeBar notice={notice} />
      <div className="no-print">
        <PageTitle
          title={c?.full_name ?? "العميل"}
          subtitle={c ? `${c.phone}${c.is_active ? "" : " — مؤرشف"}` : undefined}
          actions={
            <>
              <Link href="/admin/customers" className="btn btn-outline">← العملاء</Link>
              {canEdit && c && !editing && <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}>تعديل</button>}
            </>
          }
        />
      </div>
      <DataState loading={loading} error={error} onRetry={load}>
        {c && (
          <>
            {editing ? (
              <div className="no-print">
                <CustomerForm
                  initial={c}
                  onCancel={() => setEditing(false)}
                  onError={(m) => show("err", m)}
                  onSaved={(m) => {
                    setEditing(false);
                    show("ok", m);
                    load();
                  }}
                />
              </div>
            ) : (
              <Card title="بيانات العميل" className="no-print">
                <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                  <Info k="الهاتف" v={<span className="ltr inline-block">{c.phone}</span>} />
                  <Info k="هاتف آخر" v={c.phone2 ? <span className="ltr inline-block">{c.phone2}</span> : "—"} />
                  <Info k="المحافظة / المنطقة" v={[c.governorate_name, c.area_name].filter(Boolean).join(" - ") || "—"} />
                  <Info k="العنوان" v={c.address || "—"} />
                  <Info k="الموقع" v={c.maps_url ? <a href={c.maps_url} target="_blank" rel="noopener noreferrer" className="text-olive-700 underline">فتح الخريطة</a> : "—"} />
                  <Info k="ملاحظات" v={c.notes || "—"} />
                </dl>
              </Card>
            )}

            {canPay && c.is_active && (
              <div className="no-print">
                <PaymentForm
                  customerId={c.id}
                  openOrders={openOrders}
                  onDone={() => {
                    show("ok", "تم تسجيل الدفعة.");
                    load();
                    setStmtKey((k) => k + 1);
                  }}
                  onError={(m) => show("err", m)}
                />
              </div>
            )}

            {canBalances && <Statement key={stmtKey} customerId={c.id} customerName={c.full_name} phone={c.phone} />}

            <div className="no-print space-y-6">
              <section>
                <h2 className="mb-3 font-display text-xl text-olive-900">سجل الطلبات</h2>
                <DataState loading={false} empty={orders.length === 0} emptyText="لا توجد طلبات لهذا العميل.">
                  <TableWrap>
                    <thead>
                      <tr>
                        <th className={th}>الطلب</th><th className={th}>التاريخ</th><th className={th}>الحالة</th><th className={th}>الإجمالي</th><th className={th}>المدفوع</th><th className={th}>المتبقي</th><th className={th}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => {
                        const rem = o.status === "cancelled" ? 0 : Number(o.total) - Number(o.returned_amount) - Number(o.paid_amount);
                        return (
                          <tr key={o.id}>
                            <td className={td}><span className="ltr inline-block">{o.order_code}</span>{o.source === "staff" && <span className="ms-2 text-xs text-olive-700">(موظف)</span>}</td>
                            <td className={td}>{formatDate(o.created_at)}</td>
                            <td className={td}><StatusBadge status={o.status} /></td>
                            <td className={td}>{formatPrice(o.total)}</td>
                            <td className={td}>{formatPrice(o.paid_amount)}</td>
                            <td className={`${td} ${rem > 0 ? "text-red-700" : ""}`}>{formatPrice(Math.max(rem, 0))}</td>
                            <td className={td}>{o.invoice_no ? <Link href={`/admin/sales/${o.id}/invoice`} className="btn btn-outline btn-sm">فاتورة</Link> : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </TableWrap>
                </DataState>
              </section>
              <section>
                <h2 className="mb-3 font-display text-xl text-olive-900">المدفوعات</h2>
                <DataState loading={false} empty={pays.length === 0} emptyText="لا توجد مدفوعات مسجلة.">
                  <TableWrap>
                    <thead>
                      <tr><th className={th}>إيصال</th><th className={th}>التاريخ</th><th className={th}>النوع</th><th className={th}>المبلغ</th><th className={th}>الطريقة</th><th className={th}>ملاحظات</th></tr>
                    </thead>
                    <tbody>
                      {pays.map((p) => (
                        <tr key={p.id}>
                          <td className={td}>{p.receipt_no}</td>
                          <td className={td}>{formatDate(p.paid_at)}</td>
                          <td className={td}>{p.kind === "payment" ? "دفعة" : "استرداد"}</td>
                          <td className={td}>{formatPrice(p.amount)}</td>
                          <td className={td}>{methodLabel(p.method)}</td>
                          <td className={td}>{p.notes || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </TableWrap>
                </DataState>
              </section>
            </div>
          </>
        )}
      </DataState>
    </div>
  );
}

function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-olive-800/70">{k}:</dt>
      <dd>{v}</dd>
    </div>
  );
}

function PaymentForm({ customerId, openOrders, onDone, onError }: { customerId: string; openOrders: OrderRow[]; onDone: () => void; onError: (m: string) => void }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [order, setOrder] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const idem = useIdemKey();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const a = num(amount);
    if (a === null || a <= 0) return onError("اكتب مبلغًا صحيحًا.");
    if (!window.confirm(`تسجيل دفعة بقيمة ${formatPrice(a)}؟ لا يمكن تعديلها بعد التسجيل.`)) return;
    setBusy(true);
    const r = await rpc("record_customer_payment", {
      p_customer: customerId,
      p_order: order || null,
      p_amount: a,
      p_method: method,
      p_notes: notes.trim() || null,
      p_idem: idem.get(),
    });
    setBusy(false);
    if (!r.ok) return onError(r.error);
    idem.reset();
    setAmount("");
    setNotes("");
    setOrder("");
    onDone();
  }

  return (
    <Card title="تسجيل دفعة">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="المبلغ (ج.م)"><input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
        <Field label="طريقة الدفع">
          <select className="field" value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </Field>
        <Field label="على طلب (اختياري)">
          <select className="field" value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="">دفعة على الحساب</option>
            {openOrders.map((o) => (
              <option key={o.id} value={o.id}>{o.order_code} — متبقي {formatPrice(Number(o.total) - Number(o.returned_amount) - Number(o.paid_amount))}</option>
            ))}
          </select>
        </Field>
        <Field label="ملاحظات"><input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="sm:col-span-2 lg:col-span-4">
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "جارٍ التسجيل…" : "تسجيل الدفعة"}</button>
        </div>
      </form>
    </Card>
  );
}

function Statement({ customerId, customerName, phone }: { customerId: string; customerName: string; phone: string }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<StmtRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await rpc<StmtRow[]>("customer_statement", { p_customer: customerId, p_from: from || null, p_to: to || null });
    if (r.ok) setRows(r.data ?? []);
    else setError(r.error);
    setLoading(false);
  }, [customerId, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const last = rows.length ? Number(rows[rows.length - 1].balance) : 0;
  const totCharge = rows.reduce((s, r) => s + Number(r.charge), 0);
  const totPay = rows.reduce((s, r) => s + Number(r.payment), 0);

  return (
    <section className="print-sheet rounded-2xl border border-beige-200 bg-cream-50 p-5 sm:p-6">
      <div className="mb-4 hidden print:block">
        <h1 className="font-display text-3xl">بدر | BADR</h1>
        <p className="text-lg font-bold">كشف حساب عميل</p>
        <p>{customerName} — <span className="ltr inline-block">{phone}</span></p>
        <p className="text-sm">{from ? `من ${from}` : ""} {to ? `إلى ${to}` : ""} — تاريخ الطباعة: {today()}</p>
      </div>
      <div className="no-print mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-xl text-olive-900">كشف الحساب</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="من"><input type="date" className="field ltr" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى"><input type="date" className="field ltr" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <button type="button" className="btn btn-outline" onClick={() => window.print()} disabled={loading || !!error}>طباعة</button>
        </div>
      </div>
      <DataState loading={loading} error={error} empty={rows.length === 0} emptyText="لا توجد حركات في هذه الفترة." onRetry={load}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr><th className={th}>التاريخ</th><th className={th}>المرجع</th><th className={th}>البيان</th><th className={th}>عليه</th><th className={th}>له</th><th className={th}>الرصيد</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className={td}>{r.entry_date ? formatDate(r.entry_date) : "—"}</td>
                  <td className={td}>{r.ref ?? "—"}</td>
                  <td className={td}>{r.description}</td>
                  <td className={td}>{Number(r.charge) ? formatPrice(r.charge) : "—"}</td>
                  <td className={td}>{Number(r.payment) ? formatPrice(r.payment) : "—"}</td>
                  <td className={`${td} font-medium`}>{formatPrice(r.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <td className={td} colSpan={3}>الإجمالي</td>
                <td className={td}>{formatPrice(totCharge)}</td>
                <td className={td}>{formatPrice(totPay)}</td>
                <td className={td}>{last < 0 ? `${formatPrice(-last)} (له)` : formatPrice(last)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-3 text-xs text-olive-800/70">الرصيد الموجب = مبلغ مستحق على العميل. السالب = رصيد للعميل عندنا.</p>
      </DataState>
    </section>
  );
}
