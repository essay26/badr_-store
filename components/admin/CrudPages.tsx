"use client";

import { formatPrice } from "@/lib/format";
import { CrudManager, type FieldDef } from "./CrudManager";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rows = Record<string, any>[];

export function CategoriesAdmin({ initial }: { initial: Rows }) {
  const fields: FieldDef[] = [
    { key: "name_ar", label: "اسم التصنيف", type: "text", required: true },
    { key: "slug", label: "الرابط المختصر", type: "ltr", hint: "اتركه فارغًا ليُنشأ تلقائيًا من الاسم." },
    { key: "image_url", label: "صورة التصنيف (اختيارية)", type: "image" },
    { key: "is_active", label: "ظاهر في المتجر", type: "toggle" },
  ];
  return (
    <CrudManager
      table="categories"
      singular="تصنيف"
      fields={fields}
      defaults={{ name_ar: "", slug: "", image_url: null, is_active: true }}
      initial={initial}
      slugFrom="name_ar"
      imageFolder="categories"
      summary={(r) => ({ title: r.name_ar, subtitle: r.slug, image: r.image_url ?? null })}
      emptyText="لا توجد تصنيفات. أضف تصنيفًا لتنظيم منتجاتك."
    />
  );
}

export function OffersAdmin({ initial }: { initial: Rows }) {
  const fields: FieldDef[] = [
    { key: "title_ar", label: "اسم العرض", type: "text", required: true, hint: "يظهر للعميل في ملخص الطلب. مثال: خصم الموسم" },
    { key: "code", label: "كود الخصم (اختياري)", type: "ltr", hint: "إن تركته فارغًا يُطبَّق العرض تلقائيًا على كل طلب مؤهل. وإن كتبت كودًا فيجب أن يدخله العميل." },
    {
      key: "discount_type",
      label: "نوع الخصم",
      type: "select",
      required: true,
      options: [
        { value: "percent", label: "نسبة مئوية %" },
        { value: "fixed", label: "مبلغ ثابت (ج.م)" },
      ],
    },
    { key: "discount_value", label: "قيمة الخصم", type: "number", required: true },
    { key: "min_order_amount", label: "الحد الأدنى للطلب (ج.م)", type: "number", hint: "اتركه 0 لأي مبلغ." },
    { key: "max_uses", label: "أقصى عدد مرات الاستخدام (اختياري)", type: "number", hint: "اتركه فارغًا لعدد غير محدود." },
    { key: "starts_at", label: "يبدأ في (اختياري)", type: "datetime" },
    { key: "ends_at", label: "ينتهي في (اختياري)", type: "datetime" },
    { key: "is_active", label: "مفعّل", type: "toggle" },
  ];
  return (
    <CrudManager
      table="offers"
      singular="عرض"
      fields={fields}
      defaults={{ title_ar: "", code: "", discount_type: "percent", discount_value: "", min_order_amount: 0, max_uses: "", starts_at: null, ends_at: null, is_active: true }}
      initial={initial}
      hasSort={false}
      summary={(r) => ({
        title: r.title_ar,
        subtitle: `${r.discount_type === "percent" ? `${r.discount_value}%` : formatPrice(r.discount_value)} — ${r.code ? `الكود: ${r.code}` : "تلقائي"}${Number(r.min_order_amount) > 0 ? ` — من ${formatPrice(r.min_order_amount)}` : ""} — استُخدم ${r.used_count ?? 0}${r.max_uses ? ` من ${r.max_uses}` : ""} مرة`,
      })}
      emptyText="لا توجد عروض. أنشئ خصمًا موسميًا أو كود خصم."
    />
  );
}

export function BannersAdmin({ initial }: { initial: Rows }) {
  const fields: FieldDef[] = [
    { key: "title_ar", label: "العنوان", type: "text" },
    { key: "subtitle_ar", label: "نص فرعي", type: "text" },
    { key: "image_url", label: "صورة البانر", type: "image" },
    { key: "button_text", label: "نص الزر", type: "text" },
    { key: "button_url", label: "رابط الزر", type: "ltr", hint: "مثال: /products أو https://…" },
    { key: "starts_at", label: "يبدأ في (اختياري)", type: "datetime" },
    { key: "ends_at", label: "ينتهي في (اختياري)", type: "datetime" },
    { key: "is_active", label: "ظاهر", type: "toggle" },
  ];
  return (
    <CrudManager
      table="banners"
      singular="بانر"
      fields={fields}
      defaults={{ title_ar: "", subtitle_ar: "", image_url: null, button_text: "", button_url: "", starts_at: null, ends_at: null, is_active: true }}
      initial={initial}
      imageFolder="banners"
      summary={(r) => ({ title: r.title_ar || "بانر بدون عنوان", subtitle: r.subtitle_ar ?? undefined, image: r.image_url ?? null })}
      emptyText="لا توجد بانرات. تظهر البانرات بعد الغلاف في الصفحة الرئيسية."
    />
  );
}

export function TestimonialsAdmin({ initial }: { initial: Rows }) {
  const fields: FieldDef[] = [
    { key: "customer_name", label: "اسم العميل", type: "text", required: true },
    { key: "body", label: "نص الرأي", type: "textarea", required: true, hint: "أضف آراء حقيقية فقط من عملائك." },
    {
      key: "rating",
      label: "التقييم",
      type: "select",
      numeric: true,
      options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} من 5` })),
    },
    { key: "is_active", label: "ظاهر في المتجر", type: "toggle" },
  ];
  return (
    <CrudManager
      table="testimonials"
      singular="رأي"
      fields={fields}
      defaults={{ customer_name: "", body: "", rating: "", is_active: true }}
      initial={initial}
      summary={(r) => ({ title: r.customer_name, subtitle: r.body })}
      emptyText="لا توجد آراء بعد. لن يظهر قسم «آراء العملاء» في المتجر حتى تضيف رأيًا حقيقيًا."
    />
  );
}

const SECTION_LABELS: Record<string, string> = {
  hero: "الغلاف (Hero)",
  featured_products: "المنتجات المميزة",
  categories: "التصنيفات",
  features: "لماذا بدر؟ (نقاط)",
  about: "عن بدر",
  banners: "البانرات",
  testimonials: "آراء العملاء",
  contact: "التواصل",
  custom: "قسم مخصص",
};

export function SectionsAdmin({ initial }: { initial: Rows }) {
  const is = (...types: string[]) => (d: Record<string, unknown>) => types.includes(String(d.type));
  const fields: FieldDef[] = [
    { key: "type", label: "نوع القسم", type: "select", required: true, lockOnEdit: true, options: Object.entries(SECTION_LABELS).map(([value, label]) => ({ value, label })) },
    { key: "title", label: "العنوان", type: "text" },
    { key: "subtitle", label: "نص فرعي", type: "text", showIf: is("hero", "featured_products", "categories", "testimonials", "contact", "custom") },
    { key: "body", label: "النص", type: "textarea", showIf: is("about", "custom") },
    { key: "image_url", label: "الصورة", type: "image", hint: "في الغلاف تظهر الصورة داخل القمر الذهبي.", showIf: is("hero", "about", "custom") },
    { key: "items", label: "النقاط", type: "items", showIf: is("features") },
    { key: "button_text", label: "نص الزر", type: "text", showIf: is("hero", "featured_products", "about", "custom") },
    { key: "button_url", label: "رابط الزر", type: "ltr", showIf: is("hero", "featured_products", "about", "custom"), hint: "مثال: /products" },
    { key: "is_active", label: "ظاهر في الصفحة الرئيسية", type: "toggle" },
  ];
  return (
    <CrudManager
      table="home_sections"
      singular="قسم"
      fields={fields}
      defaults={{ type: "custom", title: "", subtitle: "", body: "", image_url: null, items: [], button_text: "", button_url: "", is_active: true }}
      initial={initial}
      imageFolder="home"
      protectDelete={(r) => r.type === "hero"}
      summary={(r) => ({ title: SECTION_LABELS[r.type] ?? r.type, subtitle: r.title ?? undefined })}
    />
  );
}
