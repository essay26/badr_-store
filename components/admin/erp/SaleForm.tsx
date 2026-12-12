"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { rpc, useIdemKey, num } from "@/lib/admin/rpc";
import { PAYMENT_METHODS } from "@/lib/admin/labels";
import { formatNumber, formatPrice, lineName } from "@/lib/format";
import { ORDER_STATUS_LABELS } from "@/lib/types";
import { DataState } from "@/components/admin/DataState";
import { Card, Field, NoticeBar, nz, useNotice } from "@/components/admin/ui";

type Cust = { id: string; full_name: string; phone: string };
type Variant = { id: string; name: string; price: number; unit: string | null; min: number; step: number; track: boolean; stock: number };
type Line = { variant_id: string; qty: string };
type SaleResult = { order_id: string; invoice_no: number | null; order_code: string; total?: number; remaining?: number };

const STATUSES = ["confirmed", "pending", "preparing", "shipped", "delivered"] as const;

export function SaleForm({ canPay }: { canPay: boolean }) {
  const router = useRouter();
  const [custs, setCusts] = useState<Cust[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, show] = useNotice();
  const idem = useIdemKey();
  const [busy, setBusy] = useState(false);

  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [custId, setCustId] = useState("");
  const [custQ, setCustQ] = useState("");
  const [nc, setNc] = useState({ full_name: "", phone: "", governorate_name: "", area_name: "", address: "" });
  const [lines, setLines] = useState<Line[]>([{ variant_id: "", qty: "1" }]);
  const [varQ, setVarQ] = useState("");
  const [discount, setDiscount] = useState("");
  const [fee, setFee] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState("cash");
  const [status, setStatus] = useState<string>("confirmed");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    (async () => {
      const db = getBrowserSupabase();
      const [c, v, inv] = await Promise.all([
        db.from("customers").select("id, full_name, phone").eq("is_active", true).order("full_name").limit(3000),
        db.from("product_variants").select("id, label_ar, price, unit_ar, min_quantity, quantity_step, products!inner(name_ar, archived_at)").eq("is_active", true),
        db.from("inventory").select("variant_id, stock_qty, track_stock"),
      ]);
      if (c.error || v.error) {
        setError(friendlyError(c.error ?? v.error));
        setLoading(false);
        return;
      }
      setCusts((c.data ?? []) as Cust[]);
      const invMap = new Map(((inv.data ?? []) as { variant_id: string; stock_qty: number; track_stock: boolean }[]).map((i) => [i.variant_id, i]));
      type VR = { id: string; label_ar: string | null; price: number; unit_ar: string | null; min_quantity: number; quantity_step: number; products: { name_ar: string; archived_at: string | null } | { name_ar: string; archived_at: string | null }[] };
      const list = ((v.data ?? []) as unknown as VR[])
        .map((r) => {
          const p = Array.isArray(r.products) ? r.products[0] : r.products;
          const i = invMap.get(r.id);
          return p && !p.archived_at
            ? { id: r.id, name: lineName(p.name_ar, r.label_ar), price: Number(r.price), unit: r.unit_ar, min: Number(r.min_quantity), step: Number(r.quantity_step), track: !!i?.track_stock, stock: Number(i?.stock_qty ?? 0) }
            : null;
        })
        .filter((x): x is Variant => x !== null)
        .sort((a, b) => a.name.localeCompare(b.name, "ar"));
      setVariants(list);
      setLoading(false);
    })();
  }, []);

  const vmap = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const filteredCusts = useMemo(() => {
    const t = custQ.trim().toLowerCase().replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
    const l = t ? custs.filter((c) => c.full_name.toLowerCase().includes(t) || c.phone.includes(t)) : custs;
    return l.slice(0, 100);
  }, [custs, custQ]);
  const filteredVars = useMemo(() => {
    const t = varQ.trim().toLowerCase();
    return t ? variants.filter((v) => v.name.toLowerCase().includes(t)) : variants;
  }, [variants, varQ]);

  const subtotal = lines.reduce((s, l) => {
    const v = vmap.get(l.variant_id);
    const q = num(l.qty);
    return v && q && q > 0 ? s + Math.round(v.price * q * 100) / 100 : s;
  }, 0);
  const disc = num(discount) ?? 0;
  const feeN = num(fee);
  const total = subtotal - disc + (feeN ?? 0);
  const paidN = num(paid) ?? 0;

  const warnings = lines
    .map((l) => {
      const v = vmap.get(l.variant_id);
      const q = num(l.qty) ?? 0;
      return v && v.track && q > v.stock ? `${v.name}: المتاح في المخزون ${formatNumber(v.stock)} فقط.` : null;
    })
    .filter(Boolean) as string[];

  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const items = lines.filter((l) => l.variant_id);
    if (items.length === 0) return show("err", "أضف منتجًا واحدًا على الأقل.");
    const parsed = items.map((l) => ({ variant_id: l.variant_id, quantity: num(l.qty) }));
    if (parsed.some((p) => p.quantity === null || p.quantity <= 0)) return show("err", "راجع الكميات.");
    if (mode === "existing" && !custId) return show("err", "اختر العميل.");
    if (mode === "new" && (nc.full_name.trim().length < 2 || !nc.phone.trim())) return show("err", "اكتب اسم العميل ورقم هاتفه.");
    if (disc < 0 || disc > subtotal) return show("err", "الخصم غير صحيح.");
    if (feeN !== null && feeN < 0) return show("err", "رسوم التوصيل غير صحيحة.");
    if (paidN < 0 || paidN > total) return show("err", "المبلغ المدفوع أكبر من الإجمالي.");
    const msg = `تأكيد البيع بإجمالي ${formatPrice(total)}؟` + (warnings.length ? "\nتنبيه: بعض الكميات أكبر من المخزون المتاح." : "");
    if (!window.confirm(msg)) return;
    setBusy(true);
    const r = await rpc<SaleResult>("create_sale", {
      p_customer_id: mode === "existing" ? custId : null,
      p_new_customer:
        mode === "new"
          ? { full_name: nc.full_name.trim(), phone: nc.phone.trim(), governorate_name: nz(nc.governorate_name), area_name: nz(nc.area_name), address: nz(nc.address) }
          : null,
      p_items: parsed,
      p_discount: disc,
      p_delivery_fee: feeN,
      p_paid: paidN,
      p_method: method,
      p_status: status,
      p_notes: nz(notes),
      p_address: null,
      p_idem: idem.get(),
    });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    idem.reset();
    show("ok", "تم تسجيل البيع.");
    router.push(r.data?.invoice_no ? `/admin/sales/${r.data.order_id}/invoice` : "/admin/sales");
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <NoticeBar notice={notice} />
      <DataState loading={loading} error={error}>
        <Card title="العميل">
          <div className="mb-4 flex gap-3">
            <button type="button" className={`btn btn-sm ${mode === "existing" ? "btn-primary" : "btn-outline"}`} onClick={() => setMode("existing")}>عميل حالي</button>
            <button type="button" className={`btn btn-sm ${mode === "new" ? "btn-primary" : "btn-outline"}`} onClick={() => setMode("new")}>عميل جديد</button>
          </div>
          {mode === "existing" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="بحث بالاسم أو الهاتف"><input className="field" value={custQ} onChange={(e) => setCustQ(e.target.value)} /></Field>
              <Field label="العميل">
                <select className="field" value={custId} onChange={(e) => setCustId(e.target.value)} size={1}>
                  <option value="">— اختر —</option>
                  {filteredCusts.map((c) => <option key={c.id} value={c.id}>{c.full_name} — {c.phone}</option>)}
                </select>
              </Field>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="الاسم *"><input className="field" value={nc.full_name} onChange={(e) => setNc({ ...nc, full_name: e.target.value })} /></Field>
              <Field label="الهاتف *"><input className="field ltr" inputMode="tel" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></Field>
              <Field label="المحافظة"><input className="field" value={nc.governorate_name} onChange={(e) => setNc({ ...nc, governorate_name: e.target.value })} /></Field>
              <Field label="المنطقة"><input className="field" value={nc.area_name} onChange={(e) => setNc({ ...nc, area_name: e.target.value })} /></Field>
              <Field label="العنوان" className="sm:col-span-2"><input className="field" value={nc.address} onChange={(e) => setNc({ ...nc, address: e.target.value })} /></Field>
              <p className="field-hint sm:col-span-2">إن كان الهاتف مسجلًا من قبل سيُستخدم العميل الموجود.</p>
            </div>
          )}
        </Card>

        <Card title="المنتجات">
          <Field label="بحث عن منتج"><input className="field mb-3 max-w-sm" value={varQ} onChange={(e) => setVarQ(e.target.value)} /></Field>
          <div className="space-y-3">
            {lines.map((l, i) => {
              const v = vmap.get(l.variant_id);
              const q = num(l.qty) ?? 0;
              return (
                <div key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_120px_120px_auto]">
                  <Field label="المنتج">
                    <select className="field" value={l.variant_id} onChange={(e) => { const nv = vmap.get(e.target.value); setLine(i, { variant_id: e.target.value, qty: nv ? String(nv.min) : "1" }); }}>
                      <option value="">— اختر —</option>
                      {(v && !filteredVars.includes(v) ? [v, ...filteredVars] : filteredVars).map((x) => (
                        <option key={x.id} value={x.id}>{x.name} — {formatPrice(x.price)}{x.track ? ` (متاح ${formatNumber(x.stock)})` : ""}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label={v?.unit ? `الكمية (${v.unit})` : "الكمية"}>
                    <input className="field" inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />
                  </Field>
                  <div className="pb-3 text-sm">{v ? formatPrice(v.price * q) : "—"}</div>
                  <button type="button" className="btn btn-outline btn-sm mb-2" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, k) => k !== i) : ls))} aria-label="حذف السطر">حذف</button>
                </div>
              );
            })}
          </div>
          <button type="button" className="btn btn-outline btn-sm mt-4" onClick={() => setLines((ls) => [...ls, { variant_id: "", qty: "1" }])}>+ إضافة منتج</button>
          {warnings.length > 0 && (
            <ul className="mt-4 space-y-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {warnings.map((w) => <li key={w}>تنبيه: {w}</li>)}
            </ul>
          )}
        </Card>

        <Card title="الدفع والتفاصيل">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="الخصم (ج.م)"><input className="field" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
            <Field label="رسوم التوصيل (ج.م)" hint="اتركها فارغة إن لم تُحدد"><input className="field" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} /></Field>
            <Field label="حالة الطلب">
              <select className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
                {STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}
              </select>
            </Field>
            {canPay && <Field label="المدفوع الآن (ج.م)"><input className="field" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>}
            <Field label="طريقة الدفع">
              <select className="field" value={method} onChange={(e) => setMethod(e.target.value)}>
                {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                <option value="cod">الدفع عند الاستلام</option>
              </select>
            </Field>
            <Field label="ملاحظات"><input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
          <dl className="mt-6 max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt>المجموع</dt><dd>{formatPrice(subtotal)}</dd></div>
            <div className="flex justify-between"><dt>الخصم</dt><dd>- {formatPrice(disc)}</dd></div>
            <div className="flex justify-between"><dt>التوصيل</dt><dd>{formatPrice(feeN ?? 0)}</dd></div>
            <div className="flex justify-between border-t border-beige-300 pt-1 text-base font-bold"><dt>الإجمالي</dt><dd>{formatPrice(total)}</dd></div>
            {canPay && <div className="flex justify-between"><dt>المتبقي</dt><dd>{formatPrice(Math.max(total - paidN, 0))}</dd></div>}
          </dl>
          <button type="submit" className="btn btn-primary mt-6" disabled={busy}>{busy ? "جارٍ الحفظ…" : "تأكيد البيع"}</button>
        </Card>
      </DataState>
    </form>
  );
}
