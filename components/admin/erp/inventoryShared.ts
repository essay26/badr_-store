"use client";
import { getBrowserSupabase } from "@/lib/supabase/client";

export type InvItem = {
  variant_id: string;
  name: string;
  sku: string | null;
  unit: string | null;
  stock_qty: number;
  min_stock: number;
  track_stock: boolean;
  cost: number | null; // null = unknown (or not allowed)
};

export const MOVE_LABELS: Record<string, string> = {
  opening: "رصيد افتتاحي",
  purchase: "شراء",
  purchase_cancel: "إلغاء شراء",
  sale: "بيع",
  sale_cancel: "إلغاء بيع",
  return_in: "مرتجع",
  adjust_in: "تسوية بالزيادة",
  adjust_out: "تسوية بالنقص",
  damage: "تالف",
  stocktake: "جرد",
  fill_out: "تعبئة (خارج)",
  fill_in: "تعبئة (داخل)",
};

type Row = {
  variant_id: string;
  sku: string | null;
  stock_unit: string | null;
  stock_qty: number | string;
  min_stock: number | string;
  track_stock: boolean;
  product_variants: { label_ar: string | null; unit_ar: string | null; sort_order: number | null; products: { name_ar: string } | { name_ar: string }[] | null } | { label_ar: string | null; unit_ar: string | null; sort_order: number | null; products: { name_ar: string } | { name_ar: string }[] | null }[] | null;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

export async function loadInventory(canCost: boolean): Promise<InvItem[]> {
  const db = getBrowserSupabase();
  const { data, error } = await db
    .from("inventory")
    .select("variant_id, sku, stock_unit, stock_qty, min_stock, track_stock, product_variants(label_ar, unit_ar, sort_order, products(name_ar))")
    .limit(2000);
  if (error) throw new Error("تعذّر تحميل المخزون.");
  const costs = new Map<string, number | null>();
  if (canCost) {
    const c = await db.from("inventory_costs").select("variant_id, cost_price").limit(5000);
    if (!c.error) for (const r of (c.data ?? []) as { variant_id: string; cost_price: number | string | null }[]) costs.set(r.variant_id, r.cost_price === null ? null : Number(r.cost_price));
  }
  const items = ((data ?? []) as unknown as Row[]).map((r) => {
    const v = one(r.product_variants);
    const p = one(v?.products ?? null);
    const label = v?.label_ar ? ` - ${v.label_ar}` : "";
    return {
      variant_id: r.variant_id,
      name: `${p?.name_ar ?? "صنف"}${label}`,
      sku: r.sku,
      unit: r.stock_unit || v?.unit_ar || null,
      stock_qty: Number(r.stock_qty),
      min_stock: Number(r.min_stock),
      track_stock: r.track_stock,
      cost: costs.get(r.variant_id) ?? null,
    } as InvItem;
  });
  return items.sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
