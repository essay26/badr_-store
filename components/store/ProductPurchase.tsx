"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";
import { formatNumber, formatPrice, formatQty } from "@/lib/format";
import { useCart, normalizeQty } from "./CartProvider";
import { MinusIcon, PlusIcon } from "./icons";

export function ProductPurchase({ product }: { product: Product }) {
  const variants = product.product_variants ?? [];
  const router = useRouter();
  const { add } = useCart();
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const variant = variants.find((v) => v.id === variantId) ?? variants[0];
  const [qty, setQty] = useState(variant ? variant.min_quantity : 1);

  if (!variant) return <p className="text-olive-800/70">هذا المنتج غير متاح حاليًا.</p>;

  const showPicker = variants.length > 1 || Boolean(variant.label_ar);

  function pick(id: string) {
    const v = variants.find((x) => x.id === id);
    if (!v) return;
    setVariantId(id);
    setQty(v.min_quantity);
  }

  function change(delta: number) {
    setQty((q) => normalizeQty(q + delta * variant.quantity_step, variant.min_quantity, variant.quantity_step, variant.max_quantity));
  }

  function addToCart(goCheckout: boolean) {
    add(
      {
        variantId: variant.id,
        productId: product.id,
        slug: product.slug,
        name: product.name_ar,
        label: variant.label_ar,
        unit: variant.unit_ar,
        price: variant.price,
        image: product.image_url,
        min: variant.min_quantity,
        step: variant.quantity_step,
        max: variant.max_quantity,
      },
      qty,
    );
    if (goCheckout) router.push("/checkout");
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="text-4xl font-bold text-olive-900">{formatPrice(variant.price)}</span>
        {variant.unit_ar && <span className="text-olive-800/70">للـ{variant.unit_ar} الواحد</span>}
        {variant.compare_at_price != null && variant.compare_at_price > variant.price && (
          <del className="text-lg text-olive-800/50">{formatPrice(variant.compare_at_price)}</del>
        )}
      </div>

      {showPicker && (
        <fieldset>
          <legend className="field-label">الحجم / العبوة</legend>
          <div className="flex flex-wrap gap-2.5">
            {variants.map((v) => {
              const active = v.id === variant.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => pick(v.id)}
                  aria-pressed={active}
                  className={`rounded-2xl border px-5 py-3 text-start transition duration-200 ${
                    active ? "border-olive-800 bg-olive-800 text-cream shadow-soft" : "border-beige-300 bg-cream-50 text-olive-900 hover:border-olive-600"
                  }`}
                >
                  <span className="block text-[15px] font-medium">{v.label_ar || product.name_ar}</span>
                  <span className={`block text-sm ${active ? "text-gold-300" : "text-olive-800/70"}`}>{formatPrice(v.price)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div>
        <span className="field-label">{variant.unit_ar ? `الكمية (${variant.unit_ar})` : "الكمية"}</span>
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex items-center rounded-full border border-beige-300 bg-cream-50">
            <button type="button" onClick={() => change(-1)} disabled={qty <= variant.min_quantity} className="p-3.5 text-olive-800 transition hover:text-gold-600 disabled:opacity-30" aria-label="تقليل الكمية">
              <MinusIcon />
            </button>
            <span className="min-w-12 text-center text-lg font-medium tabular-nums" aria-live="polite">
              {formatNumber(qty)}
            </span>
            <button type="button" onClick={() => change(1)} disabled={variant.max_quantity != null && qty >= variant.max_quantity} className="p-3.5 text-olive-800 transition hover:text-gold-600 disabled:opacity-30" aria-label="زيادة الكمية">
              <PlusIcon />
            </button>
          </div>
          <span className="text-olive-800/80">
            الإجمالي: <strong className="text-olive-900">{formatPrice(variant.price * qty)}</strong>
          </span>
        </div>
        {variant.min_quantity > 1 && (
          <p className="field-hint">الحد الأدنى للطلب: {formatQty(variant.min_quantity, variant.unit_ar)}</p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => addToCart(false)} className="btn btn-primary min-w-48 flex-1 sm:flex-none">
          أضف إلى السلة
        </button>
        <button type="button" onClick={() => addToCart(true)} className="btn btn-gold min-w-40 flex-1 sm:flex-none">
          اطلب الآن
        </button>
      </div>
    </div>
  );
}
