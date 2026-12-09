"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { toLocalPhone, toWhatsAppNumber } from "@/lib/format";
import type { Settings } from "@/lib/types";
import { ImageUpload } from "./ImageUpload";
import { Card, Field, NoticeBar, nz, useNotice } from "./ui";

export function SettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [notice, show] = useNotice();
  const [busy, setBusy] = useState(false);
  const [s, setS] = useState({
    brand_name_ar: initial.brand_name_ar ?? "",
    brand_name_en: initial.brand_name_en ?? "",
    tagline_ar: initial.tagline_ar ?? "",
    logo_url: initial.logo_url,
    whatsapp_number: toLocalPhone(initial.whatsapp_number),
    phone: initial.phone ?? "",
    email: initial.email ?? "",
    address_ar: initial.address_ar ?? "",
    working_hours_ar: initial.working_hours_ar ?? "",
    instagram_url: initial.instagram_url ?? "",
    facebook_url: initial.facebook_url ?? "",
    tiktok_url: initial.tiktok_url ?? "",
    announcement_ar: initial.announcement_ar ?? "",
    footer_note_ar: initial.footer_note_ar ?? "",
    seo_title: initial.seo_title ?? "",
    seo_description: initial.seo_description ?? "",
  });
  const up = (k: keyof typeof s, v: string | null) => setS((p) => ({ ...p, [k]: v }));
  const text = (k: keyof typeof s) => (s[k] as string) ?? "";

  async function save() {
    if (!s.brand_name_ar.trim()) return show("err", "اسم المتجر بالعربية مطلوب.");
    const wa = toWhatsAppNumber(s.whatsapp_number);
    if (wa.length < 11 || wa.length > 15) return show("err", "رقم واتساب غير صحيح. مثال: 01036369264");
    for (const k of ["instagram_url", "facebook_url", "tiktok_url"] as const) {
      const v = text(k).trim();
      if (v && !/^https?:\/\//i.test(v)) return show("err", "روابط التواصل الاجتماعي يجب أن تبدأ بـ https://");
    }
    setBusy(true);
    const { error } = await getBrowserSupabase()
      .from("settings")
      .upsert({
        id: 1,
        brand_name_ar: s.brand_name_ar.trim(),
        brand_name_en: s.brand_name_en.trim() || "BADR",
        tagline_ar: nz(s.tagline_ar),
        logo_url: s.logo_url,
        whatsapp_number: wa,
        phone: nz(s.phone),
        email: nz(s.email),
        address_ar: nz(s.address_ar),
        working_hours_ar: nz(s.working_hours_ar),
        instagram_url: nz(s.instagram_url),
        facebook_url: nz(s.facebook_url),
        tiktok_url: nz(s.tiktok_url),
        announcement_ar: nz(s.announcement_ar),
        footer_note_ar: nz(s.footer_note_ar),
        seo_title: nz(s.seo_title),
        seo_description: nz(s.seo_description),
      });
    setBusy(false);
    if (error) return show("err", friendlyError(error));
    show("ok", "تم حفظ الإعدادات");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <Card title="هوية المتجر">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="اسم المتجر (عربي)"><input className="field" value={s.brand_name_ar} onChange={(e) => up("brand_name_ar", e.target.value)} /></Field>
          <Field label="اسم المتجر (إنجليزي)"><input className="field ltr text-end" value={s.brand_name_en} onChange={(e) => up("brand_name_en", e.target.value)} /></Field>
          <div className="sm:col-span-2">
            <ImageUpload value={s.logo_url} onChange={(u) => up("logo_url", u)} folder="brand" label="الشعار (يُفضّل PNG بخلفية شفافة)" />
            <p className="field-hint">إن لم ترفع شعارًا يظهر اسم المتجر مكتوبًا بخط أنيق.</p>
          </div>
          <Field label="شريط إعلان أعلى الموقع (اختياري)" className="sm:col-span-2"><input className="field" value={s.announcement_ar} onChange={(e) => up("announcement_ar", e.target.value)} /></Field>
          <Field label="نص أسفل الموقع (اختياري)" className="sm:col-span-2"><textarea className="field min-h-20" value={s.footer_note_ar} onChange={(e) => up("footer_note_ar", e.target.value)} /></Field>
        </div>
      </Card>

      <Card title="واتساب والتواصل">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="رقم واتساب لاستقبال الطلبات" hint="اكتبه بالصيغة المحلية (01…) وسنحوّله تلقائيًا للصيغة الدولية.">
            <input className="field ltr text-end" inputMode="tel" value={s.whatsapp_number} onChange={(e) => up("whatsapp_number", e.target.value)} />
          </Field>
          <Field label="رقم هاتف للاتصال (اختياري)"><input className="field ltr text-end" inputMode="tel" value={s.phone} onChange={(e) => up("phone", e.target.value)} /></Field>
          <Field label="البريد الإلكتروني (اختياري)"><input className="field ltr text-end" type="email" value={s.email} onChange={(e) => up("email", e.target.value)} /></Field>
          <Field label="مواعيد العمل (اختياري)"><input className="field" value={s.working_hours_ar} onChange={(e) => up("working_hours_ar", e.target.value)} /></Field>
          <Field label="العنوان (اختياري)" className="sm:col-span-2"><input className="field" value={s.address_ar} onChange={(e) => up("address_ar", e.target.value)} /></Field>
          <Field label="إنستغرام"><input className="field ltr text-end" placeholder="https://instagram.com/…" value={s.instagram_url} onChange={(e) => up("instagram_url", e.target.value)} /></Field>
          <Field label="فيسبوك"><input className="field ltr text-end" placeholder="https://facebook.com/…" value={s.facebook_url} onChange={(e) => up("facebook_url", e.target.value)} /></Field>
          <Field label="تيك توك"><input className="field ltr text-end" placeholder="https://tiktok.com/@…" value={s.tiktok_url} onChange={(e) => up("tiktok_url", e.target.value)} /></Field>
        </div>
      </Card>

      <Card title="ظهور الموقع في جوجل (اختياري)">
        <div className="grid gap-5">
          <Field label="عنوان الصفحة"><input className="field" value={s.seo_title} onChange={(e) => up("seo_title", e.target.value)} /></Field>
          <Field label="وصف الموقع"><textarea className="field min-h-20" value={s.seo_description} onChange={(e) => up("seo_description", e.target.value)} /></Field>
        </div>
      </Card>

      <div className="sticky bottom-4 flex justify-end">
        <button type="button" className="btn btn-primary px-12 shadow-lift" onClick={save} disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ الإعدادات"}</button>
      </div>
    </div>
  );
}
