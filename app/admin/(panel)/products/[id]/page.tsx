import { requirePerm } from "@/lib/admin/staff";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { ProductEditor } from "@/components/admin/ProductEditor";
import type { Category, Product } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("products.edit");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createServerSupabase();
  const [{ data: product }, { data: categories }] = await Promise.all([
    db.from("products").select("*, product_variants(*), product_images(*)").eq("id", id).maybeSingle(),
    db.from("categories").select("*").order("sort_order"),
  ]);
  if (!product) notFound();
  const p = product as Product;
  p.product_variants = [...(p.product_variants ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  p.product_images = [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  // The key forces a fresh editor (with real variant ids) after every save + refresh.
  const key = [p.id, ...(p.product_variants ?? []).map((v) => v.id), ...(p.product_images ?? []).map((i) => i.id)].join("|");
  return <ProductEditor key={key} product={p} categories={(categories ?? []) as Category[]} />;
}
