"use client";

import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { rpc } from "@/lib/admin/rpc";
import { fetchAll, lineProfit, SALE_STATUSES, type CostLine } from "@/lib/admin/erp-fetch";
import { addDays, cairoDayOf, cairoDayStartISO, cairoMonthStart, cairoToday } from "@/lib/admin/erp-dates";
import { downloadCsv, type CsvCell } from "@/lib/admin/csv";
import { formatNumber, formatPrice } from "@/lib/format";
import { Card } from "@/components/admin/ui";
import { DataState, TableWrap, td, th } from "@/components/admin/DataState";

type Props = { canFinancial: boolean; canCost: boolean; canCustomerBal: boolean; canSupplierBal: boolean; canPurchases: boolean; canExpenses: boolean };
type Period = { key: string; salesCount: number; sales: number; purchases: number; expenses: number; profit: number; unknownSales: number };
type Bal = { name: string; balance: number };
type Report = { periods: Period[]; cats: { name: string; total: number }[]; custBal: Bal[] | null; supBal: Bal[] | null; hasProfit: boolean; unknownLines: number; warnings: string[] };

const blank = (key: string): Period => ({ key, salesCount: 0, sales: 0, purchases: 0, expenses: 0, profit: 0, unknownSales: 0 });

export function ReportsView(p: Props) {
  const [from, setFrom] = useState(cairoMonthStart());
  const [to, setTo] = useState(cairoToday());
  const [mode, setMode] = useState<"daily" | "monthly">("daily");
  const [r, setR] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const withProfit = p.canFinancial && p.canCost;

  const load = useCallback(async () => {
    if (!from || !to || from > to) {
      setError("تاريخ البداية يجب أن يكون قبل تاريخ النهاية.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const db = getBrowserSupabase();
    const key = (d: string) => (mode === "monthly" ? d.slice(0, 7) : d);
    const map = new Map<string, Period>();
    const get = (k: string) => map.get(k) ?? (map.set(k, blank(k)), map.get(k)!);
    const warnings: string[] = [];
    const t0 = cairoDayStartISO(from);
    const t1 = cairoDayStartISO(addDays(to, 1));

    // Sales (and profit when allowed)
    let unknownLines = 0;
    if (withProfit) {
      const s = await fetchAll<CostLine & { orders: { created_at: string } | { created_at: string }[] }>((a, b) =>
        db.from("order_items").select("quantity, line_total, order_item_costs(unit_cost), orders!inner(status, created_at)").in("orders.status", SALE_STATUSES).gte("orders.created_at", t0).lt("orders.created_at", t1).order("id").range(a, b),
      );
      if (s.error) warnings.push(`الأرباح: ${s.error}`);
      for (const l of s.data) {
        const o = Array.isArray(l.orders) ? l.orders[0] : l.orders;
        if (!o) continue;
        const pr = get(key(cairoDayOf(o.created_at)));
        const x = lineProfit(l);
        if (x.known) pr.profit += x.profit;
        else { pr.unknownSales += x.revenue; unknownLines++; }
      }
    }
    const o = await fetchAll<{ total: number; created_at: string }>((a, b) =>
      db.from("orders").select("id, total, created_at").in("status", SALE_STATUSES).gte("created_at", t0).lt("created_at", t1).order("id").range(a, b),
    );
    if (o.error) { setError(o.error); setLoading(false); return; }
    for (const x of o.data) { const pr = get(key(cairoDayOf(x.created_at))); pr.salesCount++; pr.sales += Number(x.total); }

    if (p.canPurchases) {
      const pu = await fetchAll<{ total: number; purchase_date: string }>((a, b) =>
        db.from("purchases").select("id, total, purchase_date").eq("status", "received").gte("purchase_date", from).lte("purchase_date", to).order("id").range(a, b),
      );
      if (pu.error) warnings.push(`المشتريات: ${pu.error}`);
      for (const x of pu.data) get(key(x.purchase_date)).purchases += Number(x.total);
    }

    const catMap = new Map<string, number>();
    if (p.canExpenses) {
      const ex = await fetchAll<{ amount: number; expense_date: string; expense_categories: { name_ar: string } | { name_ar: string }[] | null }>((a, b) =>
        db.from("expenses").select("id, amount, expense_date, expense_categories(name_ar)").gte("expense_date", from).lte("expense_date", to).order("id").range(a, b),
      );
      if (ex.error) warnings.push(`المصروفات: ${ex.error}`);
      for (const x of ex.data) {
        get(key(x.expense_date)).expenses += Number(x.amount);
        const c = Array.isArray(x.expense_categories) ? x.expense_categories[0] : x.expense_categories;
        const n = c?.name_ar ?? "بدون تصنيف";
        catMap.set(n, (catMap.get(n) ?? 0) + Number(x.amount));
      }
    }

    let custBal: Bal[] | null = null, supBal: Bal[] | null = null;
    if (p.canFinancial && p.canCustomerBal) {
      const c = await rpc<{ full_name: string; balance: number }[]>("customer_balances");
      if (c.ok) custBal = (c.data ?? []).filter((x) => Math.abs(Number(x.balance)) > 0.005).map((x) => ({ name: x.full_name, balance: Number(x.balance) }));
      else warnings.push(`أرصدة العملاء: ${c.error}`);
    }
    if (p.canFinancial && p.canSupplierBal) {
      const s = await rpc<{ name: string; balance: number }[]>("supplier_balances");
      if (s.ok) supBal = (s.data ?? []).filter((x) => Math.abs(Number(x.balance)) > 0.005).map((x) => ({ name: x.name, balance: Number(x.balance) }));
      else warnings.push(`أرصدة الموردين: ${s.error}`);
    }

    setR({
      periods: [...map.values()].sort((a, b) => a.key.localeCompare(b.key)),
      cats: [...catMap.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
      custBal, supBal, hasProfit: withProfit, unknownLines, warnings,
    });
    setLoading(false);
  }, [from, to, mode, p.canPurchases, p.canExpenses, p.canFinancial, p.canCustomerBal, p.canSupplierBal, withProfit]);
  useEffect(() => {
    load();
  }, [load]);

  const sum = (f: (x: Period) => number) => (r?.periods ?? []).reduce((s, x) => s + f(x), 0);
  const totSales = sum((x) => x.sales), totPur = sum((x) => x.purchases), totExp = sum((x) => x.expenses), totProfit = sum((x) => x.profit), totUnknown = sum((x) => x.unknownSales);

  const exportCsv = () => {
    if (!r) return;
    const rows: CsvCell[][] = [["الفترة", `${from} إلى ${to}`], []];
    const head: CsvCell[] = ["الفترة", "عدد الفواتير", "المبيعات", ...(p.canPurchases ? ["المشتريات"] : []), ...(p.canExpenses ? ["المصروفات"] : []), ...(r.hasProfit ? ["الربح المعروف", "مبيعات بتكلفة غير معروفة"] : [])];
    rows.push(head);
    for (const x of r.periods) rows.push([x.key, x.salesCount, x.sales, ...(p.canPurchases ? [x.purchases] : []), ...(p.canExpenses ? [x.expenses] : []), ...(r.hasProfit ? [x.profit, x.unknownSales] : [])]);
    rows.push(["الإجمالي", sum((x) => x.salesCount), totSales, ...(p.canPurchases ? [totPur] : []), ...(p.canExpenses ? [totExp] : []), ...(r.hasProfit ? [totProfit, totUnknown] : [])]);
    if (r.cats.length) { rows.push([], ["المصروفات حسب التصنيف"], ...r.cats.map((c) => [c.name, c.total] as CsvCell[])); }
    if (r.custBal) { rows.push([], ["أرصدة العملاء"], ...r.custBal.map((c) => [c.name, c.balance] as CsvCell[])); }
    if (r.supBal) { rows.push([], ["أرصدة الموردين"], ...r.supBal.map((c) => [c.name, c.balance] as CsvCell[])); }
    downloadCsv(`تقرير-${from}-${to}`, rows);
  };

  return (
    <div className="space-y-6">
      <style>{`@media print { aside, nav, header, .no-print { display: none !important; } }`}</style>
      <Card className="no-print">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block"><span className="field-label">من</span><input className="field" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="block"><span className="field-label">إلى</span><input className="field" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <div>
            <span className="field-label">التجميع</span>
            <div className="flex gap-2">
              <button type="button" className={`btn btn-sm ${mode === "daily" ? "btn-primary" : "btn-outline"}`} onClick={() => setMode("daily")}>يومي</button>
              <button type="button" className={`btn btn-sm ${mode === "monthly" ? "btn-primary" : "btn-outline"}`} onClick={() => setMode("monthly")}>شهري</button>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <button type="button" className="btn btn-gold btn-sm" disabled={!r || loading} onClick={exportCsv}>تصدير Excel (CSV)</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}>طباعة / PDF</button>
          </div>
        </div>
      </Card>

      <DataState loading={loading} error={error} onRetry={load} empty={!!r && r.periods.length === 0 && !r.custBal && !r.supBal} emptyText="لا توجد بيانات في هذه الفترة.">
        {r && (
          <div className="space-y-6">
            {r.warnings.length > 0 && <p className="rounded-xl border border-gold/50 bg-gold-300/20 p-3 text-sm">تعذّر تحميل بعض الأقسام: {r.warnings.join(" — ")}</p>}
            <p className="hidden text-sm print:block">الفترة: {from} إلى {to}</p>

            <section>
              <h2 className="mb-3 font-display text-xl">{mode === "daily" ? "التقرير اليومي" : "التقرير الشهري"}</h2>
              <TableWrap>
                <thead>
                  <tr>
                    <th className={th}>الفترة</th><th className={th}>الفواتير</th><th className={th}>المبيعات</th>
                    {p.canPurchases && <th className={th}>المشتريات</th>}
                    {p.canExpenses && <th className={th}>المصروفات</th>}
                    {r.hasProfit && <><th className={th}>الربح المعروف</th><th className={th}>مبيعات بتكلفة غير معروفة</th></>}
                  </tr>
                </thead>
                <tbody>
                  {r.periods.map((x) => (
                    <tr key={x.key}>
                      <td className={`${td} ltr`}>{x.key}</td><td className={td}>{formatNumber(x.salesCount)}</td><td className={td}>{formatPrice(x.sales)}</td>
                      {p.canPurchases && <td className={td}>{formatPrice(x.purchases)}</td>}
                      {p.canExpenses && <td className={td}>{formatPrice(x.expenses)}</td>}
                      {r.hasProfit && <><td className={td}>{formatPrice(x.profit)}</td><td className={td}>{x.unknownSales > 0 ? formatPrice(x.unknownSales) : "—"}</td></>}
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className={td}>الإجمالي</td><td className={td}>{formatNumber(sum((x) => x.salesCount))}</td><td className={td}>{formatPrice(totSales)}</td>
                    {p.canPurchases && <td className={td}>{formatPrice(totPur)}</td>}
                    {p.canExpenses && <td className={td}>{formatPrice(totExp)}</td>}
                    {r.hasProfit && <><td className={td}>{formatPrice(totProfit)}</td><td className={td}>{totUnknown > 0 ? formatPrice(totUnknown) : "—"}</td></>}
                  </tr>
                </tbody>
              </TableWrap>
              {r.hasProfit && (
                <p className="mt-2 text-xs text-olive-800/70">
                  الربح المعروف يُحسب من البنود التي تكلفتها مسجّلة فقط (قبل الخصم والتوصيل){r.unknownLines > 0 ? `؛ ${formatNumber(r.unknownLines)} بند تكلفته غير معروفة، ربحه «غير معروف» وليس صفرًا` : ""}.
                  {p.canExpenses && ` الربح المعروف بعد المصروفات: ${formatPrice(totProfit - totExp)}.`}
                </p>
              )}
            </section>

            {p.canExpenses && r.cats.length > 0 && (
              <section>
                <h2 className="mb-3 font-display text-xl">المصروفات حسب التصنيف</h2>
                <TableWrap>
                  <thead><tr><th className={th}>التصنيف</th><th className={th}>المبلغ</th></tr></thead>
                  <tbody>{r.cats.map((c) => <tr key={c.name}><td className={td}>{c.name}</td><td className={td}>{formatPrice(c.total)}</td></tr>)}</tbody>
                </TableWrap>
              </section>
            )}

            {r.custBal && <BalTable title="أرصدة العملاء (الحالية)" rows={r.custBal} pos="مدين لنا" neg="دائن" />}
            {r.supBal && <BalTable title="أرصدة الموردين (الحالية)" rows={r.supBal} pos="مستحق للمورد" neg="رصيد لنا" />}
          </div>
        )}
      </DataState>
    </div>
  );
}

function BalTable({ title, rows, pos, neg }: { title: string; rows: Bal[]; pos: string; neg: string }) {
  return (
    <section>
      <h2 className="mb-3 font-display text-xl">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-olive-800/70">لا توجد أرصدة.</p>
      ) : (
        <TableWrap>
          <thead><tr><th className={th}>الاسم</th><th className={th}>الرصيد</th><th className={th}>الحالة</th></tr></thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={i}><td className={td}>{x.name}</td><td className={td}>{formatPrice(Math.abs(x.balance))}</td><td className={td}>{x.balance > 0 ? pos : neg}</td></tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </section>
  );
}
