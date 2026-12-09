import { createServerSupabase } from "@/lib/supabase/server";
import { ProductEditor } from "@/components/admin/ProductEditor";
import type { Category } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const db = await createServerSupabase();
  const { data } = await db.from("categories").select("*").order("sort_order");
  return <ProductEditor product={null} categories={(data ?? []) as Category[]} />;
}
