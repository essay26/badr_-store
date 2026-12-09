"use client";

import { useCart, type CartLine } from "./CartProvider";

export function QuickAdd({ line }: { line: Omit<CartLine, "qty" | "available"> }) {
  const { add } = useCart();
  return (
    <button type="button" onClick={() => add(line)} className="btn btn-primary btn-sm w-full">
      أضف إلى السلة
    </button>
  );
}
