import { requirePerm } from "@/lib/admin/staff";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { OrderDetail } from "@/components/admin/OrderDetail";
import type { Order } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("sales.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createServerSupabase();
  const { data } = await db.from("orders").select("*, order_items(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  return <OrderDetail order={data as Order} />;
}
