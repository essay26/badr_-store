"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatPrice } from "@/lib/format";
import type { Governorate } from "@/lib/types";
import { Card, ConfirmButton, NoticeBar, Toggle, nnum, useNotice } from "./ui";

type Show = (type: "ok" | "err", text: string) => void;

function feeInput(value: string, onChange: (v: string) => void, label: string) {
  return (
    <div className="relative w-36">
      <input className="field ltr py-2 pe-12 text-end" inputMode="decimal" placeholder="غير محدد" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-olive-800/50">ج.م</span>
    </div>
  );
}

function parseFee(v: string): { ok: boolean; value: number | null } {
  if (v.trim() === "") return { ok: true, value: null };
  const n = nnum(v);
  return n === null || n < 0 ? { ok: false, value: null } : { ok: true, value: n };
}

function GovCard({ gov, show, refresh }: { gov: NonNullable<Governorate>; show: Show; refresh: () => void }) {
  const [fee, setFee] = useState(gov.fee == null ? "" : String(gov.fee));
  const [areaName, setAreaName] = useState("");
  const [areaFee, setAreaFee] = useState("");
  const [open, setOpen] = useState(false);
  const areas = gov.delivery_areas ?? [];

  async function saveGov(patch: { fee?: number | null; is_active?: boolean }) {
    const { error } = await getBrowserSupabase().from("governorates").update(patch).eq("id", gov.id);
    if (error) return show("err", friendlyError(error));
    show("ok", "تم الحفظ");
    refresh();
  }

  async function addArea() {
    const name = areaName.trim();
    if (!name) return show("err", "اكتب اسم المنطقة.");
    const f = parseFee(areaFee);
    if (!f.ok) return show("err", "رسوم التوصيل غير صحيحة.");
    const { error } = await getBrowserSupabase().from("delivery_areas").insert({ governorate_id: gov.id, name_ar: name, fee: f.value, sort_order: areas.length + 1 });
    if (error) return show("err", friendlyError(error));
    setAreaName("");
    setAreaFee("");
    show("ok", "تمت إضافة المنطقة");
    refresh();
  }

  return (
    <li className={`rounded-2xl border border-beige-200 bg-cream-50 ${gov.is_active ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-center gap-4 p-4">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-32 flex-1 text-start font-medium text-olive-900">
          {gov.name_ar}
          <span className="ms-3 text-sm font-normal text-olive-800/60">{areas.length > 0 ? `${areas.length} منطقة` : "بدون مناطق"}</span>
        </button>
        {feeInput(fee, setFee, `رسوم ${gov.name_ar}`)}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            const f = parseFee(fee);
            if (!f.ok) return show("err", "رسوم التوصيل غير صحيحة.");
            void saveGov({ fee: f.value });
          }}
        >
          حفظ الرسوم
        </button>
        <Toggle checked={gov.is_active} onChange={(v) => saveGov({ is_active: v })} label="مفعّلة" />
      </div>

      {open && (
        <div className="space-y-3 border-t border-beige-200 p-4">
          <p className="text-sm text-olive-800/70">
            رسوم المحافظة: {gov.fee == null ? "غير محددة" : formatPrice(gov.fee)}. المناطق التي بدون رسوم خاصة تستخدم رسوم المحافظة. إن أضفت مناطق فسيختار العميل منطقته من القائمة.
          </p>
          {areas.map((a) => (
            <AreaRow key={a.id + String(a.fee)} area={a} show={show} refresh={refresh} />
          ))}
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-beige-100 p-3">
            <input className="field w-52 py-2" placeholder="اسم منطقة جديدة" value={areaName} onChange={(e) => setAreaName(e.target.value)} />
            {feeInput(areaFee, setAreaFee, "رسوم المنطقة")}
            <button type="button" className="btn btn-outline btn-sm" onClick={addArea}>إضافة منطقة</button>
          </div>
        </div>
      )}
    </li>
  );
}

function AreaRow({ area, show, refresh }: { area: NonNullable<Governorate["delivery_areas"]>[number]; show: Show; refresh: () => void }) {
  const [fee, setFee] = useState(area.fee == null ? "" : String(area.fee));
  const [name, setName] = useState(area.name_ar);

  async function save(patch: { name_ar?: string; fee?: number | null; is_active?: boolean }) {
    const { error } = await getBrowserSupabase().from("delivery_areas").update(patch).eq("id", area.id);
    if (error) return show("err", friendlyError(error));
    show("ok", "تم الحفظ");
    refresh();
  }
  async function remove() {
    const { error } = await getBrowserSupabase().from("delivery_areas").delete().eq("id", area.id);
    if (error) return show("err", friendlyError(error));
    show("ok", "تم حذف المنطقة");
    refresh();
  }

  return (
    <div className={`flex flex-wrap items-center gap-3 ${area.is_active ? "" : "opacity-60"}`}>
      <input className="field w-52 py-2" value={name} onChange={(e) => setName(e.target.value)} aria-label="اسم المنطقة" />
      {feeInput(fee, setFee, `رسوم ${area.name_ar}`)}
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={() => {
          const f = parseFee(fee);
          if (!f.ok || !name.trim()) return show("err", "تحقق من الاسم والرسوم.");
          void save({ name_ar: name.trim(), fee: f.value });
        }}
      >
        حفظ
      </button>
      <Toggle checked={area.is_active} onChange={(v) => save({ is_active: v })} label="مفعّلة" />
      <ConfirmButton onConfirm={remove} message={`حذف منطقة «${area.name_ar}»؟`}>حذف</ConfirmButton>
    </div>
  );
}

export function DeliveryManager({ initial }: { initial: Governorate[] }) {
  const router = useRouter();
  const [notice, show] = useNotice();
  const [bulk, setBulk] = useState("");
  const [newName, setNewName] = useState("");
  const [newFee, setNewFee] = useState("");
  const refresh = () => router.refresh();

  async function applyBulk(onlyEmpty: boolean) {
    const f = parseFee(bulk);
    if (!f.ok || f.value === null) return show("err", "اكتب رسومًا صحيحة أولًا.");
    let q = getBrowserSupabase().from("governorates").update({ fee: f.value });
    q = onlyEmpty ? q.is("fee", null) : q.not("id", "is", null);
    const { error } = await q;
    if (error) return show("err", friendlyError(error));
    show("ok", "تم تطبيق الرسوم");
    refresh();
  }

  async function addGov() {
    const name = newName.trim();
    if (!name) return show("err", "اكتب اسم المحافظة.");
    const f = parseFee(newFee);
    if (!f.ok) return show("err", "رسوم التوصيل غير صحيحة.");
    const { error } = await getBrowserSupabase().from("governorates").insert({ name_ar: name, fee: f.value, sort_order: initial.length + 1 });
    if (error) return show("err", friendlyError(error));
    setNewName("");
    setNewFee("");
    show("ok", "تمت إضافة المحافظة");
    refresh();
  }

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <Card title="رسوم موحدة بسرعة">
        <p className="mb-3 text-sm text-olive-800/70">إن كانت رسومك واحدة لمعظم المحافظات، اكتبها هنا ثم عدّل الاستثناءات بعدها.</p>
        <div className="flex flex-wrap items-center gap-3">
          {feeInput(bulk, setBulk, "رسوم موحدة")}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => applyBulk(true)}>للمحافظات بدون رسوم</button>
          <ConfirmButton className="btn btn-outline btn-sm" message="سيتم استبدال رسوم كل المحافظات بهذه القيمة. متابعة؟" onConfirm={() => applyBulk(false)}>لكل المحافظات</ConfirmButton>
        </div>
      </Card>

      <ul className="space-y-3">
        {initial.map((g) => (
          <GovCard key={g.id + String(g.fee) + String(g.is_active) + (g.delivery_areas ?? []).length} gov={g} show={show} refresh={refresh} />
        ))}
      </ul>

      <Card title="إضافة محافظة">
        <div className="flex flex-wrap items-center gap-3">
          <input className="field w-60" placeholder="اسم المحافظة" value={newName} onChange={(e) => setNewName(e.target.value)} />
          {feeInput(newFee, setNewFee, "رسوم المحافظة")}
          <button type="button" className="btn btn-outline btn-sm" onClick={addGov}>إضافة</button>
        </div>
      </Card>
    </div>
  );
}
