"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatPrice } from "@/lib/format";
import { ConfirmButton, NoticeBar, Toggle, useNotice } from "./ui";

export type ProductRow = {
  id: string;
  slug: string;
  name_ar: string;
  image_url: string | null;
  is_active: boolean;
  is_featured: boolean;
  categories: { name_ar: string } | { name_ar: string }[] | null;
  product_variants: { price: number; is_active: boolean }[];
};

export function ProductsManager({ initial }: { initial: ProductRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, show] = useNotice();

  const rows = useMemo(() => initial.filter((p) => p.name_ar.includes(q.trim())), [initial, q]);

  async function patch(id: string, values: { is_active?: boolean; is_featured?: boolean }) {
    setBusyId(id);
    const { error } = await getBrowserSupabase().from("products").update(values).eq("id", id);
    setBusyId(null);
    if (error) return show("err", friendlyError(error));
    show("ok", "تم الحفظ");
    router.refresh();
  }

  async function remove(id: string) {
    setBusyId(id);
    const { error } = await getBrowserSupabase().from("products").delete().eq("id", id);
    setBusyId(null);
    if (error) return show("err", friendlyError(error));
    show("ok", "تم حذف المنتج");
    router.refresh();
  }

  const catName = (c: ProductRow["categories"]) => (Array.isArray(c) ? c[0]?.name_ar : c?.name_ar) ?? "—";

  return (
    <div className="space-y-5">
      <NoticeBar notice={notice} />
      <input className="field max-w-sm" placeholder="ابحث في المنتجات" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
      <div className="overflow-x-auto rounded-2xl border border-beige-200 bg-cream-50">
        <table className="w-full min-w-[760px] text-[15px]">
          <thead className="text-sm text-olive-800/70">
            <tr className="border-b border-beige-200">
              {["المنتج", "التصنيف", "السعر", "مفعّل", "مميز", ""].map((h, i) => (
                <th key={i} className="p-4 text-start font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const prices = p.product_variants.map((v) => v.price);
              const min = prices.length ? Math.min(...prices) : null;
              const max = prices.length ? Math.max(...prices) : null;
              return (
                <tr key={p.id} className={`border-b border-beige-200/60 last:border-0 ${busyId === p.id ? "opacity-50" : ""}`}>
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-beige-100">
                        {p.image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image_url} alt="" className="h-full w-full object-cover" />
                        )}
                      </span>
                      <Link href={`/admin/products/${p.id}`} className="font-medium text-olive-900 hover:text-gold-600">{p.name_ar}</Link>
                    </div>
                  </td>
                  <td className="p-4 text-sm">{catName(p.categories)}</td>
                  <td className="p-4 text-sm">{min === null ? "—" : min === max ? formatPrice(min) : `${formatPrice(min)} – ${formatPrice(max)}`}</td>
                  <td className="p-4"><Toggle checked={p.is_active} label="" onChange={(v) => patch(p.id, { is_active: v })} disabled={busyId === p.id} /></td>
                  <td className="p-4"><Toggle checked={p.is_featured} label="" onChange={(v) => patch(p.id, { is_featured: v })} disabled={busyId === p.id} /></td>
                  <td className="p-4">
                    <div className="flex justify-end gap-2">
                      <Link href={`/admin/products/${p.id}`} className="btn btn-outline btn-sm">تعديل</Link>
                      <ConfirmButton onConfirm={() => remove(p.id)} message={`حذف المنتج «${p.name_ar}» نهائيًا؟`}>حذف</ConfirmButton>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-olive-800/70">لا توجد منتجات.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
