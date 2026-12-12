"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatDate, formatPrice } from "@/lib/format";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/types";
import { DataState, TableWrap, th, td } from "@/components/admin/DataState";
import { StatusBadge } from "@/components/admin/ui";

type Row = {
  id: string;
  order_code: string;
  invoice_no: number | null;
  customer_id: string | null;
  customer_name: string;
  phone: string;
  source: string;
  status: OrderStatus;
  total: number;
  paid_amount: number;
  returned_amount: number;
  created_at: string;
};

export function SalesList() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: e } = await getBrowserSupabase()
      .from("orders")
      .select("id, order_code, invoice_no, customer_id, customer_name, phone, source, status, total, paid_amount, returned_amount, created_at")
      .order("created_at", { ascending: false })
      .limit(500);
    if (e) setError(friendlyError(e));
    else setRows((data ?? []) as Row[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
    return rows.filter(
      (r) =>
        (!status || r.status === status) &&
        (!source || r.source === source) &&
        (!t || r.customer_name.toLowerCase().includes(t) || r.phone.includes(t) || r.order_code.toLowerCase().includes(t) || String(r.invoice_no ?? "").includes(t))
    );
  }, [rows, q, status, source]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3">
        <input className="field max-w-xs" placeholder="بحث: اسم، هاتف، رقم طلب أو فاتورة" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field max-w-[180px]" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}
        </select>
        <select className="field max-w-[180px]" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">كل المصادر</option>
          <option value="web">المتجر الإلكتروني</option>
          <option value="staff">موظف</option>
        </select>
      </div>
      <DataState loading={loading} error={error} empty={filtered.length === 0} emptyText="لا توجد طلبات مطابقة." onRetry={load}>
        <TableWrap>
          <thead>
            <tr>
              <th className={th}>الطلب</th><th className={th}>فاتورة</th><th className={th}>العميل</th><th className={th}>التاريخ</th><th className={th}>المصدر</th><th className={th}>الحالة</th><th className={th}>الإجمالي</th><th className={th}>المدفوع</th><th className={th}>المتبقي</th><th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const rem = r.status === "cancelled" ? 0 : Number(r.total) - Number(r.returned_amount) - Number(r.paid_amount);
              return (
                <tr key={r.id}>
                  <td className={td}><span className="ltr inline-block">{r.order_code}</span></td>
                  <td className={td}>{r.invoice_no ?? "—"}</td>
                  <td className={td}>
                    {r.customer_id ? <Link href={`/admin/customers/${r.customer_id}`} className="text-olive-800 hover:underline">{r.customer_name}</Link> : r.customer_name}
                    <div className="ltr text-xs text-olive-800/60">{r.phone}</div>
                  </td>
                  <td className={td}>{formatDate(r.created_at)}</td>
                  <td className={td}>{r.source === "staff" ? "موظف" : "المتجر"}</td>
                  <td className={td}><StatusBadge status={r.status} /></td>
                  <td className={td}>{formatPrice(r.total)}</td>
                  <td className={td}>{formatPrice(r.paid_amount)}</td>
                  <td className={`${td} ${rem > 0 ? "font-medium text-red-700" : ""}`}>{formatPrice(Math.max(rem, 0))}</td>
                  <td className={td}>
                    <div className="flex gap-2">
                      {r.invoice_no && <Link href={`/admin/sales/${r.id}/invoice`} className="btn btn-outline btn-sm">فاتورة</Link>}
                      <Link href={`/admin/orders`} className="btn btn-outline btn-sm">الطلبات</Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </DataState>
    </div>
  );
}
