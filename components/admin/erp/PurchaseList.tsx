"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatPrice } from "@/lib/format";
import { DataState, TableWrap, td, th } from "../DataState";
import { Pill, payState } from "./PurchaseShared";

type Row = { id: string; purchase_no: number; purchase_date: string; supplier_invoice_no: string | null; total: number; paid_amount: number; status: string; suppliers: { name: string } | null };
type Sup = { id: string; name: string };

export function PurchaseList() {
  const [rows, setRows] = useState<Row[]>([]);
  const [sups, setSups] = useState<Sup[]>([]);
  const [supplier, setSupplier] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const db = getBrowserSupabase();
    let q = db
      .from("purchases")
      .select("id, purchase_no, purchase_date, supplier_invoice_no, total, paid_amount, status, suppliers(name)")
      .order("created_at", { ascending: false })
      .limit(300);
    if (supplier) q = q.eq("supplier_id", supplier);
    if (status) q = q.eq("status", status);
    if (from) q = q.gte("purchase_date", from);
    if (to) q = q.lte("purchase_date", to);
    const { data, error: err } = await q;
    if (err) setError(friendlyError(err));
    else setRows((data ?? []) as unknown as Row[]);
    setLoading(false);
  }, [supplier, status, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    getBrowserSupabase()
      .from("suppliers")
      .select("id, name")
      .order("name")
      .then(({ data }) => setSups((data ?? []) as Sup[]));
  }, []);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <select className="field" value={supplier} onChange={(e) => setSupplier(e.target.value)} aria-label="المورد">
          <option value="">كل الموردين</option>
          {sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className="field" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="الحالة">
          <option value="">كل الحالات</option>
          <option value="received">مستلمة</option>
          <option value="cancelled">ملغاة</option>
        </select>
        <input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" />
        <input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" />
      </div>
      <DataState loading={loading} error={error} empty={rows.length === 0} emptyText="لا توجد فواتير شراء." onRetry={load}>
        <TableWrap>
          <thead>
            <tr>
              <th className={th}>رقم</th><th className={th}>التاريخ</th><th className={th}>المورد</th><th className={th}>فاتورة المورد</th>
              <th className={th}>الإجمالي</th><th className={th}>المدفوع</th><th className={th}>المتبقي</th><th className={th}>الحالة</th><th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const st = payState(Number(p.total), Number(p.paid_amount), p.status);
              return (
                <tr key={p.id} className={p.status === "cancelled" ? "opacity-60" : ""}>
                  <td className={td}>#{p.purchase_no}</td>
                  <td className={td}>{p.purchase_date}</td>
                  <td className={td}>{p.suppliers?.name ?? "—"}</td>
                  <td className={td}>{p.supplier_invoice_no || "—"}</td>
                  <td className={td}>{formatPrice(p.total)}</td>
                  <td className={td}>{formatPrice(p.paid_amount)}</td>
                  <td className={td}>{p.status === "cancelled" ? "—" : formatPrice(Number(p.total) - Number(p.paid_amount))}</td>
                  <td className={td}><Pill {...st} /></td>
                  <td className={td}><Link href={`/admin/purchases/${p.id}`} className="btn btn-outline btn-sm">عرض</Link></td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </DataState>
    </div>
  );
}
