"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatDate, formatPrice } from "@/lib/format";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type Order, type OrderStatus } from "@/lib/types";
import { StatusBadge } from "./ui";

type Row = Pick<Order, "id" | "order_code" | "customer_name" | "phone" | "governorate_name" | "area_name" | "total" | "status" | "created_at">;
const PAGE = 20;

export function OrdersManager() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | OrderStatus>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      const db = getBrowserSupabase();
      let query = db
        .from("orders")
        .select("id, order_code, customer_name, phone, governorate_name, area_name, total, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (status) query = query.eq("status", status);
      if (from) query = query.gte("created_at", new Date(`${from}T00:00:00`).toISOString());
      if (to) query = query.lte("created_at", new Date(`${to}T23:59:59`).toISOString());
      const term = q.replace(/[%*,()\\]/g, " ").trim();
      if (term) query = query.or(`customer_name.ilike.%${term}%,phone.ilike.%${term}%,order_code.ilike.%${term}%`);
      const { data, count: total, error: err } = await query;
      if (cancelled) return;
      if (err) setError(friendlyError(err));
      else {
        setError("");
        setRows((data ?? []) as Row[]);
        setCount(total ?? 0);
      }
      setLoading(false);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, status, from, to, page]);

  const pages = Math.max(1, Math.ceil(count / PAGE));
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(0);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-2xl border border-beige-200 bg-cream-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <input className="field" placeholder="بحث بالاسم أو الهاتف أو رقم الطلب" value={q} onChange={(e) => reset(setQ)(e.target.value)} aria-label="بحث" />
        <select className="field" value={status} onChange={(e) => reset(setStatus)(e.target.value as "" | OrderStatus)} aria-label="الحالة">
          <option value="">كل الحالات</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
          ))}
        </select>
        <input type="date" className="field ltr" value={from} onChange={(e) => reset(setFrom)(e.target.value)} aria-label="من تاريخ" />
        <input type="date" className="field ltr" value={to} onChange={(e) => reset(setTo)(e.target.value)} aria-label="إلى تاريخ" />
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-beige-200 bg-cream-50">
        <table className="w-full min-w-[720px] text-[15px]">
          <thead className="text-sm text-olive-800/70">
            <tr className="border-b border-beige-200">
              {["رقم الطلب", "العميل", "الهاتف", "المنطقة", "الإجمالي", "الحالة", "التاريخ"].map((h) => (
                <th key={h} className="p-4 text-start font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className={loading ? "opacity-50" : ""}>
            {rows.map((o) => (
              <tr key={o.id} className="border-b border-beige-200/60 last:border-0 hover:bg-beige-100/50">
                <td className="p-4"><Link href={`/admin/orders/${o.id}`} className="ltr inline-block font-medium text-olive-900 hover:text-gold-600">{o.order_code}</Link></td>
                <td className="p-4">{o.customer_name}</td>
                <td className="ltr p-4 text-end">{o.phone}</td>
                <td className="p-4 text-sm">{o.governorate_name}، {o.area_name}</td>
                <td className="p-4">{formatPrice(o.total)}</td>
                <td className="p-4"><StatusBadge status={o.status} /></td>
                <td className="p-4 text-sm text-olive-800/70">{formatDate(o.created_at)}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={7} className="p-10 text-center text-olive-800/70">لا توجد طلبات مطابقة.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-olive-800">
        <span>{count} طلب</span>
        <div className="flex items-center gap-3">
          <button className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>السابق</button>
          <span>{page + 1} / {pages}</span>
          <button className="btn btn-outline btn-sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>التالي</button>
        </div>
      </div>
    </div>
  );
}
