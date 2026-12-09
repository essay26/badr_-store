import Link from "next/link";
import type { Metadata } from "next";
import { getCategories, getProducts } from "@/lib/data";
import { ProductCard } from "@/components/store/ProductCard";
import { SearchIcon } from "@/components/store/icons";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "المنتجات" };

type SP = Promise<{ q?: string | string[]; category?: string | string[] }>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ProductsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 80);
  const category = one(sp.category);

  const [categories, products] = await Promise.all([getCategories(), getProducts({ q, category })]);

  const pill = (active: boolean) =>
    `rounded-full border px-5 py-2 text-[15px] transition ${
      active ? "border-olive-800 bg-olive-800 text-cream" : "border-beige-300 bg-cream-50 text-olive-800 hover:border-olive-600"
    }`;
  const href = (c: string) => `/products?${new URLSearchParams({ ...(c ? { category: c } : {}), ...(q ? { q } : {}) }).toString()}`;

  return (
    <div className="container-x py-12 sm:py-16">
      <header className="mb-10 sm:mb-14">
        <h1 className="text-4xl sm:text-6xl">المنتجات</h1>
        <div className="rule-gold mt-6 max-w-xs" />
      </header>

      <div className="mb-10 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <nav aria-label="التصنيفات" className="flex flex-wrap gap-2.5">
          <Link href={href("")} className={pill(!category)}>
            الكل
          </Link>
          {categories.map((c) => (
            <Link key={c.id} href={href(c.slug)} className={pill(category === c.slug)}>
              {c.name_ar}
            </Link>
          ))}
        </nav>

        <form action="/products" method="get" role="search" className="relative w-full md:max-w-xs">
          {category && <input type="hidden" name="category" value={category} />}
          <label htmlFor="q" className="sr-only">
            ابحث عن منتج
          </label>
          <input id="q" name="q" defaultValue={q} placeholder="ابحث عن منتج" className="field pe-12" />
          <button type="submit" aria-label="بحث" className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-full p-2.5 text-olive-800 hover:text-gold-600">
            <SearchIcon />
          </button>
        </form>
      </div>

      {products.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-beige-300 py-20 text-center">
          <p className="text-xl text-olive-900">لا توجد منتجات مطابقة.</p>
          <Link href="/products" className="btn btn-outline mt-6">
            عرض كل المنتجات
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-7 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
