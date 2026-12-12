"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { num, rpc, useIdemKey } from "@/lib/admin/rpc";
import { formatPrice } from "@/lib/format";
import { Card, Field, NoticeBar, nz, useNotice } from "../ui";
import { DataState } from "../DataState";
import { MethodSelect, todayCairo } from "./PurchaseShared";

type Sup = { id: string; name: string };
type Variant = { id: string; label_ar: string | null; unit_ar: string | null; products: { name_ar: string } | null };
type Line = { key: number; variant: string; qty: string; cost: string };
let seq = 1;
const newLine = (): Line => ({ key: seq++, variant: "", qty: "1", cost: "" });

export function PurchaseForm({ presetSupplier }: { presetSupplier?: string }) {
  const router = useRouter();
  const [sups, setSups] = useState<Sup[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [supplier, setSupplier] = useState(presetSupplier ?? "");
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [discount, setDiscount] = useState("");
  const [extra, setExtra] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState("cash");
  const [invoice, setInvoice] = useState("");
  const [date, setDate] = useState(todayCairo());
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, show] = useNotice();
  const idem = useIdemKey();

  useEffect(() => {
    (async () => {
      const db = getBrowserSupabase();
      const [s, v] = await Promise.all([
        db.from("suppliers").select("id, name").eq("is_active", true).order("name"),
        db.from("product_variants").select("id, label_ar, unit_ar, products(name_ar)").order("created_at"),
      ]);
      if (s.error || v.error) setError(friendlyError((s.error || v.error)!));
      setSups((s.data ?? []) as Sup[]);
      const list = ((v.data ?? []) as unknown as Variant[]).sort((a, b) => (a.products?.name_ar ?? "").localeCompare(b.products?.name_ar ?? "", "ar"));
      setVariants(list);
      setLoading(false);
    })();
  }, []);

  const sub = useMemo(() => lines.reduce((a, l) => a + Math.round((num(l.qty) ?? 0) * (num(l.cost) ?? 0) * 100) / 100, 0), [lines]);
  const d = num(discount) ?? 0;
  const x = num(extra) ?? 0;
  const p = num(paid) ?? 0;
  const total = sub - d + x;

  const setLine = (k: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supplier) return show("err", "اختر المورد.");
    const items: { variant_id: string; quantity: number; unit_cost: number }[] = [];
    for (const l of lines) {
      const q = num(l.qty);
      const c = num(l.cost);
      if (!l.variant || q === null || q <= 0 || c === null || c < 0) return show("err", "أكمل بيانات كل الأصناف (الصنف والكمية وسعر الشراء).");
      items.push({ variant_id: l.variant, quantity: q, unit_cost: c });
    }
    if (new Set(items.map((i) => i.variant_id)).size !== items.length && !window.confirm("هناك صنف مكرر في الفاتورة. هل تريد المتابعة؟")) return;
    if (d < 0 || x < 0 || p < 0) return show("err", "المبالغ لا يمكن أن تكون سالبة.");
    if (d > sub) return show("err", "الخصم أكبر من إجمالي الأصناف.");
    if (p > total) return show("err", "المدفوع أكبر من إجمالي الفاتورة.");
    if (!window.confirm(`تسجيل فاتورة شراء بإجمالي ${formatPrice(total)} ؟ سيتم زيادة المخزون.`)) return;
    setBusy(true);
    const r = await rpc<{ purchase_id: string; purchase_no: number }>("record_purchase", {
      p_supplier: supplier,
      p_items: items,
      p_discount: d,
      p_extra: x,
      p_paid: p,
      p_method: method,
      p_invoice_no: nz(invoice),
      p_date: date || null,
      p_notes: nz(notes),
      p_idem: idem.get(),
    });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    idem.reset();
    show("ok", `تم تسجيل الفاتورة رقم ${r.data?.purchase_no ?? ""}.`);
    if (r.data?.purchase_id) router.push(`/admin/purchases/${r.data.purchase_id}`);
  }

  return (
    <div>
      <NoticeBar notice={notice} />
      <DataState loading={loading} error={error}>
        <form onSubmit={submit} className="space-y-6">
          <Card title="بيانات الفاتورة">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="المورد *">
                <select className="field" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
                  <option value="">اختر المورد</option>
                  {sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="رقم فاتورة المورد">
                <input className="field" value={invoice} onChange={(e) => setInvoice(e.target.value)} />
              </Field>
              <Field label="التاريخ">
                <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card title="الأصناف">
            <div className="space-y-4">
              {lines.map((l) => {
                const v = variants.find((x) => x.id === l.variant);
                const lt = Math.round((num(l.qty) ?? 0) * (num(l.cost) ?? 0) * 100) / 100;
                return (
                  <div key={l.key} className="grid gap-3 rounded-xl border border-beige-200 bg-white/60 p-3 sm:grid-cols-12 sm:items-end">
                    <Field label="الصنف" className="sm:col-span-5">
                      <select className="field" value={l.variant} onChange={(e) => setLine(l.key, { variant: e.target.value })}>
                        <option value="">اختر الصنف</option>
                        {variants.map((x) => <option key={x.id} value={x.id}>{x.products?.name_ar ?? "منتج"}{x.label_ar ? ` - ${x.label_ar}` : ""}</option>)}
                      </select>
                    </Field>
                    <Field label={`الكمية${v?.unit_ar ? ` (${v.unit_ar})` : ""}`} className="sm:col-span-2">
                      <input className="field" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} />
                    </Field>
                    <Field label="سعر الشراء للوحدة" className="sm:col-span-2">
                      <input className="field" inputMode="decimal" value={l.cost} onChange={(e) => setLine(l.key, { cost: e.target.value })} />
                    </Field>
                    <div className="sm:col-span-2">
                      <span className="field-label">الإجمالي</span>
                      <p className="py-2 font-medium">{formatPrice(lt)}</p>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm sm:col-span-1" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((z) => z.key !== l.key))}>
                      حذف
                    </button>
                  </div>
                );
              })}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setLines((ls) => [...ls, newLine()])}>
                إضافة صنف
              </button>
            </div>
          </Card>

          <Card title="الحساب والدفع">
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="خصم"><input className="field" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
              <Field label="مصاريف إضافية (شحن...)" hint="توزع على تكلفة الأصناف"><input className="field" inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} /></Field>
              <Field label="المدفوع الآن"><input className="field" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>
              <Field label="طريقة الدفع"><MethodSelect value={method} onChange={setMethod} /></Field>
              <Field label="ملاحظات" className="sm:col-span-4"><textarea className="field" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            </div>
            <dl className="mt-5 grid gap-2 text-sm sm:max-w-sm">
              <div className="flex justify-between"><dt>إجمالي الأصناف</dt><dd>{formatPrice(sub)}</dd></div>
              <div className="flex justify-between"><dt>الإجمالي النهائي</dt><dd className="font-display text-lg">{formatPrice(total)}</dd></div>
              <div className="flex justify-between"><dt>المتبقي للمورد</dt><dd className="font-medium text-red-700">{formatPrice(total - p)}</dd></div>
            </dl>
          </Card>

          <div className="flex gap-3">
            <button className="btn btn-primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "تسجيل الفاتورة"}</button>
            <Link href="/admin/purchases" className="btn btn-outline">إلغاء</Link>
          </div>
        </form>
      </DataState>
    </div>
  );
}
