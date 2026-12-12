import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatDate, formatNumber, formatPrice } from "@/lib/format";
import type { Order } from "@/lib/types";
import { StatusBadge } from "@/components/admin/ui";
import { requirePerm, staffCan } from "@/lib/admin/staff";
import { DashboardMoney } from "@/components/admin/erp/DashboardMoney";

export const dynamic = "force-dynamic";

type Stats = {
  total_orders: number;
  pending_orders: number;
  total_sales: number;
  products_count: number;
  active_products: number;
  zones_without_fee: number;
};

export default async function AdminOverview() {
  const staff = await requirePerm();
  const can = (p: string) => staffCan(staff, p);
  const db = await createServerSupabase();
  const [{ data: stats }, { data: recent }] = await Promise.all([
    can("dashboard.view") ? db.rpc("admin_stats") : Promise.resolve({ data: null }),
    can("sales.view")
      ? db.from("orders").select("id, order_code, customer_name, total, status, created_at").order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: [] }),
  ]);
  const s = (stats ?? {}) as Partial<Stats>;
  const orders = (recent ?? []) as Pick<Order, "id" | "order_code" | "customer_name" | "total" | "status" | "created_at">[];

  const cards = [
    { label: "إجمالي الطلبات", value: formatNumber(s.total_orders ?? 0), note: `${formatNumber(s.pending_orders ?? 0)} قيد الانتظار` },
    { label: "إجمالي المبيعات", value: formatPrice(s.total_sales ?? 0), note: "الطلبات المؤكدة والمشحونة والمسلّمة" },
    { label: "عدد المنتجات", value: formatNumber(s.products_count ?? 0), note: `${formatNumber(s.active_products ?? 0)} منتج مفعّل` },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl sm:text-4xl">نظرة عامة</h1>
        <p className="mt-2 text-olive-800/75">ملخص سريع لمتجر بدر.</p>
      </div>

      {(s.zones_without_fee ?? 0) > 0 && (
        <div className="rounded-2xl border border-gold/50 bg-gold-300/20 p-5 text-olive-900">
          <p className="font-medium">لم تُحدَّد رسوم التوصيل لـ {formatNumber(s.zones_without_fee ?? 0)} محافظة.</p>
          <p className="mt-1 text-sm text-olive-800/80">سيرى العملاء أن الرسوم «تُحدد عند التأكيد» إلى أن تضيفها.</p>
          <Link href="/admin/delivery" className="btn btn-primary btn-sm mt-3">
            ضبط رسوم التوصيل
          </Link>
        </div>
      )}

      <DashboardMoney
        f={{
          sales: can("dashboard.view") || can("sales.view"),
          cost: can("inventory.cost") || can("finance.view"),
          finance: can("finance.view"),
          inventory: can("inventory.view"),
          custBal: can("customers.balances"),
          supBal: can("suppliers.balances"),
          expenses: can("expenses.view"),
        }}
      />

      {can("dashboard.view") && (
      <div className="grid gap-5 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-beige-200 bg-cream-50 p-6">
            <p className="text-sm text-olive-800/70">{c.label}</p>
            <p className="mt-2 text-3xl font-bold text-olive-900">{c.value}</p>
            <p className="mt-1 text-xs text-olive-800/60">{c.note}</p>
          </div>
        ))}
      </div>
      )}

      {can("sales.view") && (
      <section className="rounded-2xl border border-beige-200 bg-cream-50">
        <div className="flex items-center justify-between border-b border-beige-200 p-5">
          <h2 className="font-display text-xl">آخر الطلبات</h2>
          <Link href="/admin/orders" className="text-sm text-olive-800 hover:text-gold-600">عرض الكل</Link>
        </div>
        {orders.length === 0 ? (
          <p className="p-8 text-center text-olive-800/70">لا توجد طلبات بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-start text-[15px]">
              <thead className="text-sm text-olive-800/70">
                <tr className="border-b border-beige-200">
                  <th className="p-4 text-start font-medium">رقم الطلب</th>
                  <th className="p-4 text-start font-medium">العميل</th>
                  <th className="p-4 text-start font-medium">الإجمالي</th>
                  <th className="p-4 text-start font-medium">الحالة</th>
                  <th className="p-4 text-start font-medium">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="border-b border-beige-200/60 last:border-0 hover:bg-beige-100/50">
                    <td className="p-4"><Link href={`/admin/orders/${o.id}`} className="ltr inline-block font-medium text-olive-900 hover:text-gold-600">{o.order_code}</Link></td>
                    <td className="p-4">{o.customer_name}</td>
                    <td className="p-4">{formatPrice(o.total)}</td>
                    <td className="p-4"><StatusBadge status={o.status} /></td>
                    <td className="p-4 text-sm text-olive-800/70">{formatDate(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}
    </div>
  );
}
