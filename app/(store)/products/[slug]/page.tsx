import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getProductBySlug, getProducts } from "@/lib/data";
import { safeDecode } from "@/lib/format";
import { Gallery } from "@/components/store/Gallery";
import { ProductPurchase } from "@/components/store/ProductPurchase";
import { ProductCard } from "@/components/store/ProductCard";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProductBySlug(safeDecode(slug));
  if (!p) return { title: "المنتج غير موجود" };
  return { title: p.name_ar, description: p.description_ar?.slice(0, 160) || undefined, openGraph: { images: p.image_url ? [p.image_url] : undefined } };
}

export default async function ProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const product = await getProductBySlug(safeDecode(slug));
  if (!product || (product.product_variants ?? []).length === 0) notFound();

  const gallery = [product.image_url, ...(product.product_images ?? []).map((i) => i.url)].filter((u): u is string => Boolean(u));
  const unique = Array.from(new Set(gallery));

  const related = (await getProducts({ category: product.categories?.slug, limit: 8 })).filter((p) => p.id !== product.id).slice(0, 4);

  return (
    <div className="container-x py-10 sm:py-14">
      <nav aria-label="مسار التنقل" className="mb-8 text-sm text-olive-800/70">
        <Link href="/" className="hover:text-gold-600">
          الرئيسية
        </Link>
        <span className="mx-2">/</span>
        <Link href="/products" className="hover:text-gold-600">
          المنتجات
        </Link>
        {product.categories && (
          <>
            <span className="mx-2">/</span>
            <Link href={`/products?category=${encodeURIComponent(product.categories.slug)}`} className="hover:text-gold-600">
              {product.categories.name_ar}
            </Link>
          </>
        )}
      </nav>

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <Gallery images={unique} name={product.name_ar} />
        <div className="space-y-8">
          <div>
            <h1 className="text-4xl sm:text-5xl">{product.name_ar}</h1>
            <div className="rule-gold mt-5 max-w-[180px]" />
          </div>
          <ProductPurchase product={product} />
          {product.description_ar && (
            <section className="border-t border-beige-200 pt-7">
              <h2 className="mb-3 text-2xl">وصف المنتج</h2>
              <p className="whitespace-pre-line leading-9 text-olive-800">{product.description_ar}</p>
            </section>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-20 sm:mt-28">
          <h2 className="mb-10 text-3xl sm:text-4xl">منتجات أخرى</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-7 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
