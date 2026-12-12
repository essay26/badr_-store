"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { methodLabel } from "@/lib/admin/labels";
import { num, rpc, useIdemKey } from "@/lib/admin/rpc";
import { formatDate, formatPrice } from "@/lib/format";
import { Card, Field, NoticeBar, nz, useNotice } from "../ui";
import { DataState, Stat, TableWrap, td, th } from "../DataState";
import { MethodSelect, Pill, daysAgo, payState, todayCairo } from "./PurchaseShared";

type Supplier = { id: string; name: string; phone: string | null; address: string | null; notes: string | null; is_active: boolean };
type Purchase = { id: string; purchase_no: number; purchase_date: string; supplier_invoice_no: string | null; total: number; paid_amount: number; status: string };
type Payment = { id: string; amount: number; method: string; paid_at: string; notes: string | null; user_name: string | null; purchase_id: string | null };
type Line = { entry_date: string | null; entry_type: string; ref: string | null; description: string | null; charge: number; payment: number; balance: number };

export function SupplierDetail({ id, canPay, canBalances, canCreatePurchase }: { id: string; canPay: boolean; canBalances: boolean; canCreatePurchase: boolean }) {
  const [sup, setSup] = useState<Supplier | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, show] = useNotice();

  // payment form
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [purchaseId, setPurchaseId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const idem = useIdemKey();

  // statement
  const [from, setFrom] = useState(daysAgo(90));
  const [to, setTo] = useState(todayCairo());
  const [stmt, setStmt] = useState<Line[] | null>(null);
  const [stmtErr, setStmtErr] = useState("");
  const [stmtBusy, setStmtBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const db = getBrowserSupabase();
    const [s, p, pay] = await Promise.all([
      db.from("suppliers").select("id, name, phone, address, notes, is_active").eq("id", id).maybeSingle(),
      db.from("purchases").select("id, purchase_no, purchase_date, supplier_invoice_no, total, paid_amount, status").eq("supplier_id", id).order("created_at", { ascending: false }),
      db.from("supplier_payments").select("id, amount, method, paid_at, notes, user_name, purchase_id").eq("supplier_id", id).order("paid_at", { ascending: false }),
    ]);
    if (s.error) setError(friendlyError(s.error));
    else if (!s.data) setError("المورد غير موجود.");
    else setSup(s.data as Supplier);
    setPurchases((p.data ?? []) as Purchase[]);
    setPayments((pay.data ?? []) as Payment[]);
    setLoading(false);
  }, [id]);

  const loadStatement = useCallback(async () => {
    setStmtBusy(true);
    setStmtErr("");
    const r = await rpc<Line[]>("supplier_statement", { p_supplier: id, p_from: from || null, p_to: to || null });
    setStmtBusy(false);
    if (r.ok) setStmt(r.data ?? []);
    else setStmtErr(r.error);
  }, [id, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const openPurchases = purchases.filter((p) => p.status === "received" && Number(p.total) - Number(p.paid_amount) > 0);
  const owed = purchases.filter((p) => p.status === "received").reduce((a, p) => a + Number(p.total), 0) - payments.reduce((a, p) => a + Number(p.amount), 0);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    const a = num(amount);
    if (a === null || a <= 0) return show("err", "اكتب مبلغًا صحيحًا.");
    const target = purchases.find((p) => p.id === purchaseId);
    if (target && a > Number(target.total) - Number(target.paid_amount)) return show("err", "المبلغ أكبر من المتبقي على الفاتورة.");
    if (!window.confirm(`تسجيل دفعة ${formatPrice(a)} للمورد ${sup?.name ?? ""}؟`)) return;
    setBusy(true);
    const r = await rpc("record_supplier_payment", {
      p_supplier: id,
      p_purchase: purchaseId || null,
      p_amount: a,
      p_method: method,
      p_notes: nz(notes),
      p_idem: idem.get(),
    });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    idem.reset();
    show("ok", "تم تسجيل الدفعة.");
    setAmount("");
    setNotes("");
    setPurchaseId("");
    load();
    if (stmt) loadStatement();
  }

  function printStmt() {
    window.print();
  }

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <DataState loading={loading} error={error} onRetry={load}>
        {sup && (
          <>
            <Card title={sup.name}>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-olive-800/70">الهاتف</dt><dd dir="ltr" className="text-start">{sup.phone || "—"}</dd></div>
                <div><dt className="text-olive-800/70">العنوان</dt><dd>{sup.address || "—"}</dd></div>
                <div><dt className="text-olive-800/70">الحالة</dt><dd>{sup.is_active ? "نشط" : "موقوف"}</dd></div>
                {sup.notes && <div className="sm:col-span-3"><dt className="text-olive-800/70">ملاحظات</dt><dd>{sup.notes}</dd></div>}
              </dl>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/admin/suppliers" className="btn btn-outline btn-sm">رجوع للموردين</Link>
                {canCreatePurchase && sup.is_active && <Link href={`/admin/purchases/new?supplier=${sup.id}`} className="btn btn-primary btn-sm">فاتورة شراء جديدة</Link>}
              </div>
            </Card>

            {canBalances && <Stat label="المستحق للمورد" value={formatPrice(owed)} tone={owed > 0 ? "warn" : "good"} hint="إجمالي المشتريات المستلمة ناقص المدفوع" />}

            {canPay && (
              <Card title="تسجيل دفعة">
                <form onSubmit={pay} className="grid gap-4 sm:grid-cols-2">
                  <Field label="المبلغ *">
                    <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                  </Field>
                  <Field label="طريقة الدفع">
                    <MethodSelect value={method} onChange={setMethod} />
                  </Field>
                  <Field label="على فاتورة (اختياري)" className="sm:col-span-2">
                    <select className="field" value={purchaseId} onChange={(e) => setPurchaseId(e.target.value)}>
                      <option value="">دفعة على الحساب</option>
                      {openPurchases.map((p) => (
                        <option key={p.id} value={p.id}>
                          #{p.purchase_no} - متبقي {formatPrice(Number(p.total) - Number(p.paid_amount))}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="ملاحظات" className="sm:col-span-2">
                    <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </Field>
                  <div className="sm:col-span-2">
                    <button className="btn btn-primary" disabled={busy}>{busy ? "جارٍ التسجيل…" : "تسجيل الدفعة"}</button>
                  </div>
                </form>
              </Card>
            )}

            <Card title="فواتير الشراء">
              {purchases.length === 0 ? (
                <p className="text-olive-800/70">لا توجد فواتير.</p>
              ) : (
                <TableWrap>
                  <thead><tr><th className={th}>رقم</th><th className={th}>التاريخ</th><th className={th}>فاتورة المورد</th><th className={th}>الإجمالي</th><th className={th}>المدفوع</th><th className={th}>المتبقي</th><th className={th}>الحالة</th></tr></thead>
                  <tbody>
                    {purchases.map((p) => {
                      const st = payState(Number(p.total), Number(p.paid_amount), p.status);
                      return (
                        <tr key={p.id}>
                          <td className={td}><Link className="text-olive-800 underline" href={`/admin/purchases/${p.id}`}>#{p.purchase_no}</Link></td>
                          <td className={td}>{p.purchase_date}</td>
                          <td className={td}>{p.supplier_invoice_no || "—"}</td>
                          <td className={td}>{formatPrice(p.total)}</td>
                          <td className={td}>{formatPrice(p.paid_amount)}</td>
                          <td className={td}>{p.status === "cancelled" ? "—" : formatPrice(Number(p.total) - Number(p.paid_amount))}</td>
                          <td className={td}><Pill {...st} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableWrap>
              )}
            </Card>

            <Card title="الدفعات">
              {payments.length === 0 ? (
                <p className="text-olive-800/70">لا توجد دفعات.</p>
              ) : (
                <TableWrap>
                  <thead><tr><th className={th}>التاريخ</th><th className={th}>المبلغ</th><th className={th}>الطريقة</th><th className={th}>الفاتورة</th><th className={th}>ملاحظات</th><th className={th}>بواسطة</th></tr></thead>
                  <tbody>
                    {payments.map((p) => {
                      const pu = purchases.find((x) => x.id === p.purchase_id);
                      return (
                        <tr key={p.id}>
                          <td className={td}>{formatDate(p.paid_at)}</td>
                          <td className={td}>{formatPrice(p.amount)}</td>
                          <td className={td}>{methodLabel(p.method)}</td>
                          <td className={td}>{pu ? `#${pu.purchase_no}` : "على الحساب"}</td>
                          <td className={td}>{p.notes || "—"}</td>
                          <td className={td}>{p.user_name || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableWrap>
              )}
            </Card>

            {canBalances && (
              <Card title="كشف الحساب">
                <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
                  <Field label="من"><input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                  <Field label="إلى"><input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
                  <button className="btn btn-primary" onClick={loadStatement} disabled={stmtBusy}>{stmtBusy ? "جارٍ التحميل…" : "عرض الكشف"}</button>
                  {stmt && <button className="btn btn-outline" onClick={printStmt}>طباعة</button>}
                </div>
                {stmtErr && <p role="alert" className="text-sm text-red-700">{stmtErr}</p>}
                {stmt && (
                  <div id="supplier-stmt-print">
                    <style>{`@media print { body * { visibility: hidden !important; } #supplier-stmt-print, #supplier-stmt-print * { visibility: visible !important; } #supplier-stmt-print { position: absolute; inset-inline: 0; top: 0; padding: 16px; background: #fff; } }`}</style>
                    <h3 className="mb-1 font-display text-lg">كشف حساب: {sup.name}</h3>
                    <p className="mb-3 text-sm text-olive-800/70">من {from || "البداية"} إلى {to || "اليوم"}</p>
                    {stmt.length === 0 ? (
                      <p className="text-olive-800/70">لا توجد حركات في هذه الفترة.</p>
                    ) : (
                      <TableWrap>
                        <thead><tr><th className={th}>التاريخ</th><th className={th}>المرجع</th><th className={th}>البيان</th><th className={th}>مشتريات (عليه)</th><th className={th}>مدفوع (له)</th><th className={th}>الرصيد</th></tr></thead>
                        <tbody>
                          {stmt.map((l, i) => (
                            <tr key={i}>
                              <td className={td}>{l.entry_date ? formatDate(l.entry_date) : "—"}</td>
                              <td className={td} dir="ltr">{l.ref || "—"}</td>
                              <td className={td}>{l.description}</td>
                              <td className={td}>{Number(l.charge) ? formatPrice(l.charge) : "—"}</td>
                              <td className={td}>{Number(l.payment) ? formatPrice(l.payment) : "—"}</td>
                              <td className={`${td} font-medium`}>{formatPrice(l.balance)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </TableWrap>
                    )}
                    <p className="mt-3 text-xs text-olive-800/60">الرصيد الموجب = مبلغ مستحق للمورد.</p>
                  </div>
                )}
              </Card>
            )}
          </>
        )}
      </DataState>
    </div>
  );
}
