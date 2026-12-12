"use client";

import { PAYMENT_METHODS } from "@/lib/admin/labels";

/** Today's date (Cairo) as yyyy-mm-dd, for date inputs. */
export function todayCairo(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function daysAgo(n: number): string {
  const d = new Date(Date.now() - n * 86400000);
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function MethodSelect({ value, onChange, className = "field" }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select className={className} value={value} onChange={(e) => onChange(e.target.value)}>
      {PAYMENT_METHODS.map((m) => (
        <option key={m.value} value={m.value}>
          {m.label}
        </option>
      ))}
    </select>
  );
}

export const PURCHASE_STATUS_LABELS: Record<string, string> = { received: "مستلمة", cancelled: "ملغاة" };

/** Payment state of a purchase invoice. */
export function payState(total: number, paid: number, status: string): { label: string; cls: string } {
  if (status === "cancelled") return { label: "ملغاة", cls: "bg-red-100 text-red-800" };
  if (paid >= total && total > 0) return { label: "مدفوعة", cls: "bg-olive-100 text-olive-800" };
  if (paid > 0) return { label: "مدفوعة جزئيًا", cls: "bg-amber-100 text-amber-900" };
  return { label: "غير مدفوعة", cls: "bg-red-100 text-red-800" };
}

export function Pill({ label, cls }: { label: string; cls: string }) {
  return <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${cls}`}>{label}</span>;
}
