"use client";

import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { addDays, cairoDayStartISO } from "@/lib/admin/erp-dates";
import { Card } from "@/components/admin/ui";
import { DataState, TableWrap, td, th } from "@/components/admin/DataState";

type Row = { id: number; user_name: string | null; action: string; entity: string | null; entity_id: string | null; details: unknown; created_at: string };

const PAGE = 50;
const ACTIONS: Record<string, string> = { insert: "إضافة", update: "تعديل", delete: "حذف", login: "تسجيل دخول" };
const ENTITIES: Record<string, string> = {
  products: "المنتجات", product_variants: "أحجام المنتجات", categories: "التصنيفات", settings: "الإعدادات", offers: "العروض",
  governorates: "المحافظات", delivery_areas: "مناطق التوصيل", banners: "البانرات", home_sections: "الصفحة الرئيسية",
  testimonials: "آراء العملاء", orders: "الطلبات", admins: "الموظفون", staff_permissions: "صلاحيات الموظفين", auth: "الدخول",
  suppliers: "الموردون", inventory: "المخزون", inventory_costs: "تكلفة المخزون", stock_movements: "حركة المخزون",
  fillings: "التعبئة", stocktakes: "الجرد", customers: "العملاء", purchases: "المشتريات", supplier_payments: "مدفوعات الموردين",
  customer_payments: "مدفوعات العملاء", returns: "المرتجعات", expenses: "المصروفات", expense_categories: "تصنيفات المصروفات",
  finance_settings: "الإعدادات المالية",
};

export function ActivityLog() {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [who, setWho] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    let q = getBrowserSupabase()
      .from("activity_log")
      .select("id, user_name, action, entity, entity_id, details, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    if (action) q = q.eq("action", action);
    if (entity) q = q.eq("entity", entity);
    const w = who.trim().replace(/[%,()]/g, "");
    if (w) q = q.ilike("user_name", `%${w}%`);
    if (from) q = q.gte("created_at", cairoDayStartISO(from));
    if (to) q = q.lt("created_at", cairoDayStartISO(addDays(to, 1)));
    const { data, count, error: err } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
    if (err) setError(friendlyError(err, "تعذّر تحميل السجل."));
    else {
      setRows((data ?? []) as Row[]);
      setTotal(count ?? 0);
    }
    setLoading(false);
  }, [action, entity, who, from, to, page]);
  useEffect(() => {
    load();
  }, [load]);

  const setF = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(0);
  };
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select className="field" value={action} onChange={(e) => setF(setAction)(e.target.value)} aria-label="نوع العملية">
            <option value="">كل العمليات</option>
            {Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="field" value={entity} onChange={(e) => setF(setEntity)(e.target.value)} aria-label="القسم">
            <option value="">كل الأقسام</option>
            {Object.entries(ENTITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="field" placeholder="اسم المستخدم" value={who} onChange={(e) => setF(setWho)(e.target.value)} />
          <input className="field" type="date" value={from} onChange={(e) => setF(setFrom)(e.target.value)} aria-label="من تاريخ" />
          <input className="field" type="date" value={to} onChange={(e) => setF(setTo)(e.target.value)} aria-label="إلى تاريخ" />
        </div>
      </Card>

      <DataState loading={loading} error={error} onRetry={load} empty={rows.length === 0} emptyText="لا توجد سجلات مطابقة.">
        <TableWrap>
          <thead>
            <tr>
              <th className={th}>الوقت</th>
              <th className={th}>المستخدم</th>
              <th className={th}>العملية</th>
              <th className={th}>القسم</th>
              <th className={th}>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={`${td} whitespace-nowrap`}>{formatDate(r.created_at)}</td>
                <td className={td}>{r.user_name || "—"}</td>
                <td className={td}>{ACTIONS[r.action] ?? r.action}</td>
                <td className={td}>
                  {r.entity ? ENTITIES[r.entity] ?? r.entity : "—"}
                  {r.entity_id && <span className="ltr block max-w-[140px] truncate text-xs text-olive-800/50">{r.entity_id}</span>}
                </td>
                <td className={td}>
                  {r.details ? (
                    <details>
                      <summary className="cursor-pointer text-olive-700">عرض</summary>
                      <pre dir="ltr" className="mt-2 max-h-60 max-w-[420px] overflow-auto whitespace-pre-wrap break-all rounded-lg bg-beige-100 p-3 text-xs">{JSON.stringify(r.details, null, 2)}</pre>
                    </details>
                  ) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>الصفحة {page + 1} من {pages} ({total} سجل)</span>
          <div className="flex gap-2">
            <button type="button" className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>السابق</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>التالي</button>
          </div>
        </div>
      </DataState>
    </div>
  );
}
