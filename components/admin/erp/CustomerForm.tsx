"use client";

import { useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { Card, Field, Toggle, nz } from "@/components/admin/ui";

export type CustomerRow = {
  id: string;
  full_name: string;
  phone: string;
  phone2: string | null;
  governorate_name: string | null;
  area_name: string | null;
  address: string | null;
  maps_url: string | null;
  notes: string | null;
  is_active: boolean;
  created_at?: string;
};

/** Add / edit a customer. Direct insert/update is allowed by RLS for customers.edit (no money involved). */
export function CustomerForm({
  initial,
  onSaved,
  onCancel,
  onError,
}: {
  initial?: CustomerRow | null;
  onSaved: (msg: string) => void;
  onCancel: () => void;
  onError: (msg: string) => void;
}) {
  const [f, setF] = useState({
    full_name: initial?.full_name ?? "",
    phone: initial?.phone ?? "",
    phone2: initial?.phone2 ?? "",
    governorate_name: initial?.governorate_name ?? "",
    area_name: initial?.area_name ?? "",
    address: initial?.address ?? "",
    maps_url: initial?.maps_url ?? "",
    notes: initial?.notes ?? "",
    is_active: initial?.is_active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (f.full_name.trim().length < 2) return onError("اكتب اسم العميل.");
    if (!f.phone.trim()) return onError("اكتب رقم الهاتف.");
    setBusy(true);
    try {
      const db = getBrowserSupabase();
      const payload = {
        full_name: f.full_name.trim(),
        phone: f.phone.trim(),
        phone2: nz(f.phone2),
        governorate_name: nz(f.governorate_name),
        area_name: nz(f.area_name),
        address: nz(f.address),
        maps_url: nz(f.maps_url),
        notes: nz(f.notes),
        is_active: f.is_active,
      };
      if (initial) {
        const { error } = await db.from("customers").update(payload).eq("id", initial.id);
        if (error) return onError(friendlyError(error));
        onSaved("تم حفظ بيانات العميل.");
      } else {
        const {
          data: { user },
        } = await db.auth.getUser();
        const { error } = await db.from("customers").insert({ ...payload, created_by: user?.id ?? null });
        if (error) {
          const dup = /duplicate key|unique/i.test(error.message ?? "");
          return onError(dup ? "يوجد عميل بنفس رقم الهاتف بالفعل (ربما مؤرشف)." : friendlyError(error));
        }
        onSaved("تمت إضافة العميل.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={initial ? "تعديل العميل" : "إضافة عميل"}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="الاسم *"><input className="field" value={f.full_name} onChange={(e) => set("full_name", e.target.value)} maxLength={100} required /></Field>
        <Field label="رقم الهاتف *"><input className="field ltr" inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} required /></Field>
        <Field label="هاتف آخر"><input className="field ltr" inputMode="tel" value={f.phone2} onChange={(e) => set("phone2", e.target.value)} /></Field>
        <Field label="المحافظة"><input className="field" value={f.governorate_name} onChange={(e) => set("governorate_name", e.target.value)} /></Field>
        <Field label="المنطقة"><input className="field" value={f.area_name} onChange={(e) => set("area_name", e.target.value)} /></Field>
        <Field label="رابط الموقع (خرائط)"><input className="field ltr" value={f.maps_url} onChange={(e) => set("maps_url", e.target.value)} placeholder="https://" /></Field>
        <Field label="العنوان" className="sm:col-span-2"><input className="field" value={f.address} onChange={(e) => set("address", e.target.value)} maxLength={300} /></Field>
        <Field label="ملاحظات" className="sm:col-span-2"><textarea className="field" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} maxLength={2000} /></Field>
        {initial && (
          <div className="sm:col-span-2">
            <Toggle checked={f.is_active} onChange={(v) => set("is_active", v)} label={f.is_active ? "عميل نشط" : "مؤرشف (لن يظهر في البيع)"} />
          </div>
        )}
        <div className="flex gap-3 sm:col-span-2">
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
          <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>إلغاء</button>
        </div>
      </form>
    </Card>
  );
}
