"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/types";

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-olive-800/75">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-beige-200 bg-cream-50 p-5 sm:p-6 ${className}`}>
      {title && <h2 className="mb-4 font-display text-xl text-olive-900">{title}</h2>}
      {children}
    </section>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint block">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-3 text-sm text-olive-900 disabled:opacity-50"
    >
      <span className={`relative h-6 w-11 rounded-full transition ${checked ? "bg-olive-600" : "bg-beige-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "start-[22px]" : "start-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

export type Notice = { type: "ok" | "err"; text: string } | null;

export function useNotice(): [Notice, (type: "ok" | "err", text: string) => void, () => void] {
  const [notice, setNotice] = useState<Notice>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((type: "ok" | "err", text: string) => {
    setNotice({ type, text });
    if (timer.current) clearTimeout(timer.current);
    if (type === "ok") timer.current = setTimeout(() => setNotice(null), 3500);
  }, []);
  const clear = useCallback(() => setNotice(null), []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return [notice, show, clear];
}

export function NoticeBar({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <div
      role={notice.type === "err" ? "alert" : "status"}
      className={`fixed inset-x-4 top-4 z-[70] mx-auto max-w-md rounded-xl px-5 py-3 text-center text-sm shadow-lift ${
        notice.type === "ok" ? "bg-olive-800 text-cream" : "bg-red-700 text-white"
      }`}
    >
      {notice.text}
    </div>
  );
}

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  confirmed: "bg-sky-100 text-sky-900",
  preparing: "bg-violet-100 text-violet-900",
  shipped: "bg-indigo-100 text-indigo-900",
  delivered: "bg-olive-100 text-olive-800",
  cancelled: "bg-red-100 text-red-800",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${STATUS_STYLE[status]}`}>{ORDER_STATUS_LABELS[status]}</span>;
}

export function ConfirmButton({ onConfirm, children, message = "هل أنت متأكد؟ لا يمكن التراجع عن هذا الإجراء.", className = "btn btn-danger btn-sm", disabled }: { onConfirm: () => void; children: ReactNode; message?: string; className?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={className}
      onClick={() => {
        if (window.confirm(message)) onConfirm();
      }}
    >
      {children}
    </button>
  );
}

/** Empty string -> null, otherwise trimmed. */
export const nz = (v: string): string | null => (v.trim() === "" ? null : v.trim());
/** Empty string -> null, otherwise a number. */
export const nnum = (v: string): number | null => {
  const t = v.trim().replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
