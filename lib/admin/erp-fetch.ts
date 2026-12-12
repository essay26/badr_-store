"use client";

import { friendlyError } from "@/lib/errors";

type Page = PromiseLike<{ data: unknown[] | null; error: { message?: string } | null }>;

/** Reads every row past the 1000-row API limit by looping .range(). */
export async function fetchAll<T>(make: (from: number, to: number) => Page, size = 1000, max = 50): Promise<{ data: T[]; error: string | null }> {
  const out: T[] = [];
  for (let i = 0; i < max; i++) {
    const { data, error } = await make(i * size, i * size + size - 1);
    if (error) return { data: out, error: friendlyError(error, "تعذّر تحميل البيانات.") };
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return { data: out, error: null };
}

export const SALE_STATUSES = ["confirmed", "preparing", "shipped", "delivered"];

export type CostLine = { quantity: number; line_total: number; order_item_costs: { unit_cost: number | null } | { unit_cost: number | null }[] | null };

/** Splits a sold line into known profit / sales with a known cost / sales whose cost is unknown (never treated as 0). */
export function lineProfit(l: CostLine): { known: boolean; revenue: number; profit: number } {
  const c = Array.isArray(l.order_item_costs) ? l.order_item_costs[0] : l.order_item_costs;
  const revenue = Number(l.line_total) || 0;
  if (!c || c.unit_cost === null || c.unit_cost === undefined) return { known: false, revenue, profit: 0 };
  return { known: true, revenue, profit: revenue - Number(l.quantity) * Number(c.unit_cost) };
}
