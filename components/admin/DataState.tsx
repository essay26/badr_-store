"use client";
import type { ReactNode } from "react";

/** Loading / error / empty wrapper used by every ERP page. */
export function DataState({ loading, error, empty, emptyText = "لا توجد بيانات بعد.", onRetry, children }: { loading: boolean; error?: string | null; empty?: boolean; emptyText?: string; onRetry?: () => void; children: ReactNode }) {
  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-live="polite">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-xl bg-beige-200/70" />
        ))}
        <span className="sr-only">جارٍ التحميل…</span>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
        <p>{error}</p>
        {onRetry && (
          <button type="button" className="btn btn-outline btn-sm mt-3" onClick={onRetry}>
            إعادة المحاولة
          </button>
        )}
      </div>
    );
  }
  if (empty) return <p className="rounded-2xl border border-dashed border-beige-300 p-8 text-center text-olive-800/70">{emptyText}</p>;
  return <>{children}</>;
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: "warn" | "good" }) {
  return (
    <div className="rounded-2xl border border-beige-200 bg-cream-50 p-5">
      <p className="text-sm text-olive-800/75">{label}</p>
      <p className={`mt-1 font-display text-3xl ${tone === "warn" ? "text-red-700" : tone === "good" ? "text-olive-700" : "text-olive-900"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-olive-800/60">{hint}</p>}
    </div>
  );
}

/** Table wrapper that scrolls sideways on phones instead of breaking the page. */
export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-beige-200 bg-cream-50">
      <table className="w-full min-w-[640px] text-sm">{children}</table>
    </div>
  );
}
export const th = "bg-beige-100 px-4 py-3 text-start font-medium text-olive-800";
export const td = "border-t border-beige-200 px-4 py-3 align-top";
