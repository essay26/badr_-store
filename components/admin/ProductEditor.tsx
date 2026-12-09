"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { slugify } from "@/lib/format";
import type { Category, Product } from "@/lib/types";
import { ImageUpload } from "./ImageUpload";
import { Card, ConfirmButton, Field, NoticeBar, Toggle, nnum, nz, useNotice } from "./ui";

type VariantDraft = {
  key: string;
  id?: string;
  label_ar: string;
  price: string;
  compare_at_price: string;
  unit_ar: string;
  min_quantity: string;
  quantity_step: string;
  max_quantity: string;
  is_active: boolean;
};

const blankVariant = (): VariantDraft => ({
  key: Math.random().toString(36).slice(2),
  label_ar: "",
  price: "",
  compare_at_price: "",
  unit_ar: "",
  min_quantity: "1",
  quantity_step: "1",
  max_quantity: "",
  is_active: true,
});

export function ProductEditor({ product, categories }: { product: Product | null; categories: Category[] }) {
  const router = useRouter();
  const [notice, show] = useNotice();
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState(product?.id ?? "");

  const [name, setName] = useState(product?.name_ar ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(product));
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");
  const [description, setDescription] = useState(product?.description_ar ?? "");
  const [isActive, setIsActive] = useState(product?.is_active ?? true);
  const [isFeatured, setIsFeatured] = useState(product?.is_featured ?? false);
  const [mainImage, setMainImage] = useState<string | null>(product?.image_url ?? null);
  const [gallery, setGallery] = useState<string[]>((product?.product_images ?? []).map((i) => i.url));
  const [variants, setVariants] = useState<VariantDraft[]>(
    product?.product_variants?.length
      ? product.product_variants.map((v) => ({
          key: v.id,
          id: v.id,
          label_ar: v.label_ar ?? "",
          price: String(v.price),
          compare_at_price: v.compare_at_price == null ? "" : String(v.compare_at_price),
          unit_ar: v.unit_ar ?? "",
          min_quantity: String(v.min_quantity),
          quantity_step: String(v.quantity_step),
          max_quantity: v.max_quantity == null ? "" : String(v.max_quantity),
          is_active: v.is_active,
        }))
      : [blankVariant()],
  );

  const setVariant = (key: string, patch: Partial<VariantDraft>) => setVariants((vs) => vs.map((v) => (v.key === key ? { ...v, ...patch } : v)));

  function validate(): string | null {
    if (!name.trim()) return "اكتب اسم المنتج.";
    if (!slug.trim()) return "الرابط المختصر مطلوب.";
    if (variants.length === 0) return "أضف سعرًا واحدًا على الأقل.";
    for (const v of variants) {
      const p = nnum(v.price);
      if (p === null || p < 0) return "اكتب سعرًا صحيحًا لكل حجم.";
      const min = nnum(v.min_quantity) ?? 1;
      const step = nnum(v.quantity_step) ?? 1;
      if (min <= 0 || step <= 0) return "الحد الأدنى وخطوة الكمية يجب أن تكون أكبر من صفر.";
      const max = nnum(v.max_quantity);
      if (max !== null && max < min) return "الحد الأقصى للكمية أقل من الحد الأدنى.";
      const cmp = nnum(v.compare_at_price);
      if (v.compare_at_price.trim() && (cmp === null || cmp < 0)) return "السعر قبل الخصم غير صحيح.";
    }
    return null;
  }

  async function save() {
    const problem = validate();
    if (problem) return show("err", problem);
    setBusy(true);
    const db = getBrowserSupabase();
    try {
      const values = {
        name_ar: name.trim(),
        slug: slug.trim(),
        category_id: categoryId || null,
        description_ar: nz(description),
        image_url: mainImage,
        is_active: isActive,
        is_featured: isFeatured,
      };
      let id = savedId;
      if (id) {
        const { error } = await db.from("products").update(values).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await db.from("products").insert(values).select("id").single();
        if (error) throw error;
        id = data.id as string;
        setSavedId(id); // if a later step fails, pressing Save again updates instead of duplicating
      }

      const rows = variants.map((v, i) => ({
        label_ar: nz(v.label_ar),
        price: nnum(v.price) as number,
        compare_at_price: nnum(v.compare_at_price),
        unit_ar: nz(v.unit_ar),
        min_quantity: nnum(v.min_quantity) ?? 1,
        quantity_step: nnum(v.quantity_step) ?? 1,
        max_quantity: nnum(v.max_quantity),
        is_active: v.is_active,
        sort_order: i + 1,
      }));

      const keepIds = variants.filter((v) => v.id).map((v) => v.id as string);
      const removed = (product?.product_variants ?? []).map((v) => v.id).filter((x) => !keepIds.includes(x));
      if (removed.length) {
        const { error } = await db.from("product_variants").delete().in("id", removed);
        if (error) throw error;
      }
      for (let i = 0; i < variants.length; i++) {
        const v = variants[i];
        if (v.id) {
          const { error } = await db.from("product_variants").update(rows[i]).eq("id", v.id);
          if (error) throw error;
        }
      }
      const fresh = variants.map((v, i) => ({ v, row: rows[i] })).filter((x) => !x.v.id).map((x) => ({ ...x.row, product_id: id }));
      if (fresh.length) {
        const { error } = await db.from("product_variants").insert(fresh);
        if (error) throw error;
      }

      // Gallery: replace the set (small lists, so this is simplest and safest).
      const { error: delImg } = await db.from("product_images").delete().eq("product_id", id);
      if (delImg) throw delImg;
      if (gallery.length) {
        const { error } = await db.from("product_images").insert(gallery.map((url, i) => ({ product_id: id, url, sort_order: i + 1 })));
        if (error) throw error;
      }

      show("ok", "تم حفظ المنتج");
      if (!product) router.replace(`/admin/products/${id}`);
      router.refresh();
    } catch (e) {
      show("err", friendlyError(e as { message?: string }, "تعذّر حفظ المنتج."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!product) return;
    setBusy(true);
    const { error } = await getBrowserSupabase().from("products").delete().eq("id", product.id);
    if (error) {
      setBusy(false);
      return show("err", friendlyError(error));
    }
    router.replace("/admin/products");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl">{product ? "تعديل المنتج" : "إضافة منتج"}</h1>
          <Link href="/admin/products" className="mt-2 inline-block text-sm text-olive-800 hover:text-gold-600">العودة إلى المنتجات</Link>
        </div>
        <button type="button" className="btn btn-primary px-10" onClick={save} disabled={busy}>
          {busy ? "جارٍ الحفظ…" : "حفظ"}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="space-y-6">
          <Card title="المعلومات الأساسية">
            <div className="space-y-5">
              <Field label="اسم المنتج">
                <input
                  className="field"
                  value={name}
                  maxLength={120}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slugTouched) setSlug(slugify(e.target.value));
                  }}
                />
              </Field>
              <Field label="الوصف" hint="اتركه فارغًا إن لم يكن لديك وصف — لن يظهر شيء في صفحة المنتج.">
                <textarea className="field min-h-32" value={description} onChange={(e) => setDescription(e.target.value)} />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="التصنيف">
                  <select className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">بدون تصنيف</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name_ar}</option>
                    ))}
                  </select>
                </Field>
                <Field label="الرابط المختصر" hint="يظهر في عنوان صفحة المنتج.">
                  <input className="field ltr text-end" value={slug} onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }} />
                </Field>
              </div>
            </div>
          </Card>

          <Card title="الأحجام والأسعار">
            <p className="mb-4 text-sm text-olive-800/70">كل حجم أو عبوة له سعره الخاص. إن كان للمنتج سعر واحد فقط اترك خانة الاسم فارغة.</p>
            <div className="space-y-4">
              {variants.map((v, idx) => (
                <div key={v.key} className="rounded-xl border border-beige-300 bg-cream-100 p-4">
                  <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
                    <Field label="اسم الحجم / العبوة" hint="مثال: 1 لتر أو الربع">
                      <input className="field" value={v.label_ar} onChange={(e) => setVariant(v.key, { label_ar: e.target.value })} />
                    </Field>
                    <Field label="السعر (ج.م)">
                      <input className="field ltr text-end" inputMode="decimal" value={v.price} onChange={(e) => setVariant(v.key, { price: e.target.value })} />
                    </Field>
                  </div>
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm text-olive-800 hover:text-gold-600">خيارات متقدمة (السعر قبل الخصم، الوحدة، حدود الكمية)</summary>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <Field label="السعر قبل الخصم" hint="يظهر مشطوبًا">
                        <input className="field ltr text-end" inputMode="decimal" value={v.compare_at_price} onChange={(e) => setVariant(v.key, { compare_at_price: e.target.value })} />
                      </Field>
                      <Field label="وحدة الكمية" hint="مثال: كجم (للبيع بالوزن)">
                        <input className="field" value={v.unit_ar} onChange={(e) => setVariant(v.key, { unit_ar: e.target.value })} />
                      </Field>
                      <Field label="الحد الأدنى للطلب">
                        <input className="field ltr text-end" inputMode="decimal" value={v.min_quantity} onChange={(e) => setVariant(v.key, { min_quantity: e.target.value })} />
                      </Field>
                      <Field label="خطوة الزيادة">
                        <input className="field ltr text-end" inputMode="decimal" value={v.quantity_step} onChange={(e) => setVariant(v.key, { quantity_step: e.target.value })} />
                      </Field>
                      <Field label="الحد الأقصى (اختياري)">
                        <input className="field ltr text-end" inputMode="decimal" value={v.max_quantity} onChange={(e) => setVariant(v.key, { max_quantity: e.target.value })} />
                      </Field>
                    </div>
                  </details>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <Toggle checked={v.is_active} onChange={(val) => setVariant(v.key, { is_active: val })} label="متاح للبيع" />
                    {variants.length > 1 && (
                      <ConfirmButton onConfirm={() => setVariants((vs) => vs.filter((x) => x.key !== v.key))} message="حذف هذا الحجم؟" className="text-sm text-red-700 hover:underline">
                        حذف الحجم {idx + 1}
                      </ConfirmButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-outline btn-sm mt-4" onClick={() => setVariants((vs) => [...vs, blankVariant()])}>
              إضافة حجم أو عبوة
            </button>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="الحالة">
            <div className="space-y-4">
              <Toggle checked={isActive} onChange={setIsActive} label="ظاهر في المتجر" />
              <Toggle checked={isFeatured} onChange={setIsFeatured} label="منتج مميز (يظهر في الرئيسية)" />
            </div>
          </Card>
          <Card title="الصور">
            <div className="space-y-6">
              <ImageUpload value={mainImage} onChange={setMainImage} folder="products" label="الصورة الرئيسية" />
              <div>
                <span className="field-label">صور إضافية</span>
                <div className="flex flex-wrap gap-3">
                  {gallery.map((url) => (
                    <div key={url} className="relative h-20 w-20 overflow-hidden rounded-lg border border-beige-300">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" className="h-full w-full object-cover" />
                      <button type="button" aria-label="إزالة الصورة" className="absolute end-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-olive-950/80 text-xs text-white" onClick={() => setGallery((g) => g.filter((u) => u !== url))}>
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-3">
                  <ImageUpload key={gallery.length} value={null} onChange={(u) => u && setGallery((g) => [...g, u])} folder="products" label="إضافة صورة" />
                </div>
              </div>
            </div>
          </Card>
          {product && (
            <ConfirmButton onConfirm={remove} disabled={busy} message="حذف المنتج نهائيًا؟" className="btn btn-danger btn-sm w-full">
              حذف المنتج
            </ConfirmButton>
          )}
        </div>
      </div>
    </div>
  );
}
