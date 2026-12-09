import Link from "next/link";
import type { Product } from "@/lib/types";
import { priceInfo } from "@/lib/data";
import { formatPrice } from "@/lib/format";
import { ImagePlaceholder } from "./Brand";
import { QuickAdd } from "./QuickAdd";

export function ProductCard({ product }: { product: Product }) {
  const { from, multiple, compareAt } = priceInfo(product);
  const variants = product.product_variants ?? [];
  const single = variants.length === 1 ? variants[0] : null;
  const href = `/products/${encodeURIComponent(product.slug)}`;

  return (
    <article className="group flex flex-col">
      <Link href={href} className="relative block aspect-[4/5] overflow-hidden rounded-[22px] bg-beige-100">
        {product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.image_url}
            alt={product.name_ar}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <ImagePlaceholder label={product.name_ar} />
        )}
        {product.categories?.name_ar && (
          <span className="absolute start-3 top-3 rounded-full bg-cream-100/90 px-3 py-1 text-xs text-olive-800 backdrop-blur">
            {product.categories.name_ar}
          </span>
        )}
      </Link>

      <div className="mt-4 flex flex-1 flex-col gap-1.5 px-1">
        <h3 className="font-display text-[22px] leading-snug">
          <Link href={href} className="hover:text-gold-600">
            {product.name_ar}
          </Link>
        </h3>
        <p className="flex items-baseline gap-2 text-olive-800">
          {multiple && <span className="text-sm text-olive-800/70">تبدأ من</span>}
          <span className="text-lg font-bold">{formatPrice(from)}</span>
          {compareAt != null && compareAt > from && <del className="text-sm text-olive-800/50">{formatPrice(compareAt)}</del>}
        </p>
        <div className="mt-3">
          {single ? (
            <QuickAdd
              line={{
                variantId: single.id,
                productId: product.id,
                slug: product.slug,
                name: product.name_ar,
                label: single.label_ar,
                unit: single.unit_ar,
                price: single.price,
                image: product.image_url,
                min: single.min_quantity,
                step: single.quantity_step,
                max: single.max_quantity,
              }}
            />
          ) : (
            <Link href={href} className="btn btn-outline btn-sm w-full">
              اختر الحجم
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
