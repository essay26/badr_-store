import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/ui";
import { ProductsManager, type ProductRow } from "@/components/admin/ProductsManager";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage() {
  const db = await createServerSupabase();
  const { data } = await db
    .from("products")
    .select("id, slug, name_ar, image_url, is_active, is_featured, sort_order, categories(name_ar), product_variants(price, is_active)")
    .order("sort_order")
    .order("created_at");
  return (
    <>
      <PageTitle
        title="المنتجات"
        subtitle="أضف منتجات جديدة، عدّل الأسعار، أو أوقف ظهور منتج مؤقتًا."
        actions={<Link href="/admin/products/new" className="btn btn-primary">إضافة منتج</Link>}
      />
      <ProductsManager initial={(data ?? []) as unknown as ProductRow[]} />
    </>
  );
}
