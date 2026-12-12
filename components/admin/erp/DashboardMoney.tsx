"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { rpc } from "@/lib/admin/rpc";
import { fetchAll, lineProfit, SALE_STATUSES, type CostLine } from "@/lib/admin/erp-fetch";
import { cairoMonthStart } from "@/lib/admin/erp-dates";
import { formatNumber, formatPrice } from "@/lib/format";
import { Stat } from "@/components/admin/DataState";

type M<T> = { loading: boolean; error: string | null; v: T | null };
const init = <T,>(): M<T> => ({ loading: true, error: null, v: null });

function useMetric<T>(enabled: boolean, fn: () => Promise<{ v?: T; error?: string | null }>) {
  const [m, setM] = useState<M<T>>({ loading: enabled, error: null, v: null });
  const run = useCallback(async () => {
    if (!enabled) return;
    setM({ loading: true, error: null, v: null });
    try {
      const r = await fn();
      setM({ loading: false, error: r.error ?? null, v: r.v ?? null });
    } catch {
      setM({ loading: false, error: "تعذّر التحميل.", v: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  useEffect(() => {
    run();
  }, [run]);
  return m;
}

function show<T>(m: M<T>, render: (v: T) => string): string {
  if (m.loading) return "…";
  if (m.error || m.v === null) return "—";
  return render(m.v);
}

export type DashFlags = { sales: boolean; cost: boolean; finance: boolean; inventory: boolean; custBal: boolean; supBal: boolean; expenses: boolean };

export function DashboardMoney({ f }: { f: DashFlags }) {
  const db = getBrowserSupabase;

  const profit = useMetric<{ known: number; knownRevenue: number; unknownSales: number; unknownLines: number }>(f.sales && f.cost, async () => {
    const r = await fetchAll<CostLine>((a, b) =>
      db().from("order_items").select("quantity, line_total, order_item_costs(unit_cost), orders!inner(status)").in("orders.status", SALE_STATUSES).order("id").range(a, b),
    );
    if (r.error) return { error: r.error };
    let known = 0, knownRevenue = 0, unknownSales = 0, unknownLines = 0;
    for (const l of r.data) {
      const p = lineProfit(l);
      if (p.known) { known += p.profit; knownRevenue += p.revenue; } else { unknownSales += p.revenue; unknownLines++; }
    }
    return { v: { known, knownRevenue, unknownSales, unknownLines } };
  });

  const inv = useMetric<{ value: number; unknown: number; low: { name: string; qty: number; min: number }[]; lowCount: number }>(f.inventory, async () => {
    const sel = f.cost
      ? "variant_id, stock_qty, min_stock, track_stock, product_variants(label_ar, products(name_ar)), inventory_costs(cost_price)"
      : "variant_id, stock_qty, min_stock, track_stock, product_variants(label_ar, products(name_ar))";
    type R = { stock_qty: number; min_stock: number; track_stock: boolean; product_variants: { label_ar: string | null; products: { name_ar: string } | null } | null; inventory_costs?: { cost_price: number | null } | { cost_price: number | null }[] | null };
    const r = await fetchAll<R>((a, b) => db().from("inventory").select(sel).order("variant_id").range(a, b));
    if (r.error) return { error: r.error };
    let value = 0, unknown = 0;
    const low: { name: string; qty: number; min: number }[] = [];
    for (const x of r.data) {
      const qty = Number(x.stock_qty) || 0;
      if (f.cost && qty > 0) {
        const c = Array.isArray(x.inventory_costs) ? x.inventory_costs[0] : x.inventory_costs;
        if (!c || c.cost_price === null || c.cost_price === undefined) unknown++;
        else value += qty * Number(c.cost_price);
      }
      if (x.track_stock && qty <= Number(x.min_stock)) {
        const pv = x.product_variants;
        low.push({ name: [pv?.products?.name_ar, pv?.label_ar].filter(Boolean).join(" - ") || "—", qty, min: Number(x.min_stock) });
      }
    }
    low.sort((a, b) => a.qty - b.qty);
    return { v: { value, unknown, low: low.slice(0, 5), lowCount: low.length } };
  });

  const cust = useMetric<{ total: number; count: number }>(f.custBal, async () => {
    const r = await rpc<{ balance: number }[]>("customer_balances");
    if (!r.ok) return { error: r.error };
    const d = (r.data ?? []).filter((x) => Number(x.balance) > 0.005);
    return { v: { total: d.reduce((s, x) => s + Number(x.balance), 0), count: d.length } };
  });
  const sup = useMetric<{ total: number; count: number }>(f.supBal, async () => {
    const r = await rpc<{ balance: number }[]>("supplier_balances");
    if (!r.ok) return { error: r.error };
    const d = (r.data ?? []).filter((x) => Number(x.balance) > 0.005);
    return { v: { total: d.reduce((s, x) => s + Number(x.balance), 0), count: d.length } };
  });
  const exp = useMetric<number>(f.expenses, async () => {
    const r = await fetchAll<{ amount: number }>((a, b) => db().from("expenses").select("amount").gte("expense_date", cairoMonthStart()).order("id").range(a, b));
    if (r.error) return { error: r.error };
    return { v: r.data.reduce((s, x) => s + Number(x.amount), 0) };
  });
  const cash = useMetric<number>(f.finance, async () => {
    const r = await rpc<{ method: string; net: number }[]>("cash_position");
    if (!r.ok) return { error: r.error };
    const t = (r.data ?? []).find((x) => x.method === "total");
    return t ? { v: Number(t.net) } : { error: "لا توجد بيانات." };
  });

  const any = f.cost || f.inventory || f.custBal || f.supBal || f.expenses || f.finance;
  if (!any) return null;
  const err = [profit, inv, cust, sup, exp, cash].map((m) => m.error).filter(Boolean)[0];

  return (
    <div className="space-y-4">
      {err && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">تعذّر تحميل بعض الأرقام: {err}</p>}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {f.sales && f.cost && (
          <>
            <Stat label="الربح المعروف" tone="good" value={show(profit, (v) => formatPrice(v.known))} hint="من البنود التي تكلفتها معروفة (قبل الخصم والتوصيل)" />
            <Stat
              label="مبيعات بتكلفة غير معروفة"
              value={show(profit, (v) => formatPrice(v.unknownSales))}
              hint={profit.v && profit.v.unknownLines > 0 ? `${formatNumber(profit.v.unknownLines)} بند ربحه غير معروف — لا يُحسب صفرًا` : "ربحها غير معروف"}
              tone={profit.v && profit.v.unknownLines > 0 ? "warn" : undefined}
            />
          </>
        )}
        {f.inventory && f.cost && (
          <Stat
            label="قيمة المخزون"
            value={show(inv, (v) => formatPrice(v.value))}
            hint={inv.v && inv.v.unknown > 0 ? `لا تشمل ${formatNumber(inv.v.unknown)} صنف تكلفته غير معروفة` : "بسعر التكلفة"}
            tone={inv.v && inv.v.unknown > 0 ? "warn" : undefined}
          />
        )}
        {f.inventory && (
          <Stat label="أصناف على وشك النفاد" value={show(inv, (v) => formatNumber(v.lowCount))} tone={inv.v && inv.v.lowCount > 0 ? "warn" : undefined} hint="المخزون عند الحد الأدنى أو أقل" />
        )}
        {f.custBal && <Stat label="مديونيات العملاء" value={show(cust, (v) => formatPrice(v.total))} hint={cust.v ? `${formatNumber(cust.v.count)} عميل عليهم مبالغ` : undefined} />}
        {f.supBal && <Stat label="مستحقات الموردين" value={show(sup, (v) => formatPrice(v.total))} hint={sup.v ? `${formatNumber(sup.v.count)} مورد لهم مبالغ` : undefined} />}
        {f.expenses && <Stat label="مصروفات هذا الشهر" value={show(exp, (v) => formatPrice(v))} />}
        {f.finance && <Stat label="رصيد الخزينة" value={show(cash, (v) => formatPrice(v))} hint="الرصيد الافتتاحي + المقبوضات − المدفوعات" />}
      </div>

      {f.inventory && inv.v && inv.v.low.length > 0 && (
        <section className="rounded-2xl border border-beige-200 bg-cream-50 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl">نواقص المخزون</h2>
            <Link href="/admin/inventory" className="text-sm text-olive-800 hover:text-gold-600">عرض المخزون</Link>
          </div>
          <ul className="space-y-2 text-sm">
            {inv.v.low.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 border-b border-beige-200/60 pb-2 last:border-0">
                <span>{l.name}</span>
                <span className="text-red-700">المتاح {formatNumber(l.qty)} (الحد {formatNumber(l.min)})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
