"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";

export type CartLine = {
  variantId: string;
  productId: string;
  slug: string;
  name: string;
  label: string | null;
  unit: string | null;
  price: number;
  image: string | null;
  qty: number;
  min: number;
  step: number;
  max: number | null;
  available: boolean;
};

type CartContextValue = {
  ready: boolean;
  lines: CartLine[];
  count: number;
  subtotal: number;
  add: (line: Omit<CartLine, "qty" | "available">, qty?: number) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  refresh: () => Promise<void>;
};

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = "badr_cart_v1";

/** Keep a quantity inside the allowed range and on the allowed step. */
export function normalizeQty(qty: number, min: number, step: number, max: number | null): number {
  let q = Number.isFinite(qty) ? qty : min;
  if (q < min) q = min;
  const steps = Math.round((q - min) / step);
  q = Math.round((min + steps * step) * 100) / 100;
  const cap = max ?? 1000;
  if (q > cap) q = Math.round((min + Math.floor((cap - min) / step) * step) * 100) / 100;
  return q;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load once on the client.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setLines(parsed.filter((l) => l && typeof l.variantId === "string"));
      }
    } catch {
      /* ignore corrupted storage */
    }
    setReady(true);
  }, []);

  // Save on every change (after the first load).
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      /* storage may be blocked (private mode) — the cart just won't persist */
    }
  }, [lines, ready]);

  // Keep tabs in sync.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key !== STORAGE_KEY) return;
      try {
        setLines(e.newValue ? JSON.parse(e.newValue) : []);
      } catch {
        /* ignore */
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const add = useCallback(
    (line: Omit<CartLine, "qty" | "available">, qty?: number) => {
      const wanted = qty ?? line.min;
      setLines((prev) => {
        const existing = prev.find((l) => l.variantId === line.variantId);
        if (existing) {
          return prev.map((l) =>
            l.variantId === line.variantId
              ? { ...l, ...line, available: true, qty: normalizeQty(l.qty + wanted, line.min, line.step, line.max) }
              : l,
          );
        }
        return [...prev, { ...line, available: true, qty: normalizeQty(wanted, line.min, line.step, line.max) }];
      });
      showToast("تمت الإضافة إلى السلة");
    },
    [showToast],
  );

  const setQty = useCallback((variantId: string, qty: number) => {
    setLines((prev) => prev.map((l) => (l.variantId === variantId ? { ...l, qty: normalizeQty(qty, l.min, l.step, l.max) } : l)));
  }, []);

  const remove = useCallback((variantId: string) => {
    setLines((prev) => prev.filter((l) => l.variantId !== variantId));
  }, []);

  const clear = useCallback(() => setLines([]), []);

  /** Re-reads prices and availability from the database so the cart never shows stale prices. */
  const refresh = useCallback(async () => {
    const ids = lines.map((l) => l.variantId);
    if (ids.length === 0) return;
    try {
      const db = getBrowserSupabase();
      const { data, error } = await db
        .from("product_variants")
        .select("id, product_id, label_ar, price, unit_ar, min_quantity, quantity_step, max_quantity, products(slug, name_ar, image_url)")
        .in("id", ids);
      if (error || !data) return;
      const byId = new Map<string, any>(data.map((r: any) => [r.id, r] as [string, any]));
      setLines((prev) =>
        prev.map((l) => {
          const r = byId.get(l.variantId);
          const p = r ? (Array.isArray(r.products) ? r.products[0] : r.products) : null;
          if (!r || !p) return { ...l, available: false };
          const min = Number(r.min_quantity);
          const step = Number(r.quantity_step);
          const max = r.max_quantity == null ? null : Number(r.max_quantity);
          return {
            ...l,
            productId: r.product_id,
            slug: p.slug,
            name: p.name_ar,
            label: r.label_ar,
            unit: r.unit_ar,
            image: p.image_url,
            price: Number(r.price),
            min,
            step,
            max,
            available: true,
            qty: normalizeQty(l.qty, min, step, max),
          };
        }),
      );
    } catch {
      /* offline: keep what we have */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.map((l) => l.variantId).join(",")]);

  const value = useMemo<CartContextValue>(() => {
    const live = lines.filter((l) => l.available);
    return {
      ready,
      lines,
      count: live.length,
      subtotal: live.reduce((s, l) => s + l.price * l.qty, 0),
      add,
      setQty,
      remove,
      clear,
      refresh,
    };
  }, [lines, ready, add, setQty, remove, clear, refresh]);

  return (
    <CartContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4 transition-all duration-300 ${
          toast ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-4 rounded-full bg-olive-900 py-2.5 pe-2.5 ps-5 text-sm text-cream shadow-lift">
          <span>{toast}</span>
          <Link href="/cart" className="rounded-full bg-gold px-4 py-1.5 font-medium text-olive-950 transition hover:bg-gold-300">
            عرض السلة
          </Link>
        </div>
      </div>
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
