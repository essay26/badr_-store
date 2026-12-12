"use client";

import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { rpc, num, useIdemKey } from "@/lib/admin/rpc";
import { Card, Field, NoticeBar, useNotice } from "@/components/admin/ui";
import { DataState } from "@/components/admin/DataState";
import { formatDate, formatNumber, formatPrice, formatQty } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import { loadInventory, type InvItem } from "./inventoryShared";

type Fill = {
  id: string;
  filling_no: number;
  source_name: string;
  source_qty: number | string;
  notes: string | null;
  user_name: string | null;
  created_at: string;
  filling_items: { id: string; variant_name: string; quantity: number | string }[] | null;
};
type FillCost = { filling_id: string; source_unit_cost: number | string | null; extra_cost: number | string; total_cost: number | string | null };
type Out = { key: number; variant: string; qty: string };

export function FillingManager({ canAdjust, canCost }: { canAdjust: boolean; canCost: boolean }) {
  const [items, setItems] = useState<InvItem[]>([]);
  const [fills, setFills] = useState<Fill[]>([]);
  const [costs, setCosts] = useState<Record<string, FillCost>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, show] = useNotice();

  const [source, setSource] = useState("");
  const [srcQty, setSrcQty] = useState("");
  const [outs, setOuts] = useState<Out[]>([{ key: 1, variant: "", qty: "" }]);
  const [extra, setExtra] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const idem = useIdemKey();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await loadInventory(canCost));
      const db = getBrowserSupabase();
      const { data, error: e } = await db
        .from("fillings")
        .select("id, filling_no, source_name, source_qty, notes, user_name, created_at, filling_items(id, variant_name, quantity)")
        .order("created_at", { ascending: false })
        .limit(50);
      if (e) throw new Error(friendlyError(e));
      setFills((data ?? []) as unknown as Fill[]);
      if (canCost) {
        const c = await db.from("filling_costs").select("filling_id, source_unit_cost, extra_cost, total_cost").limit(500);
        const m: Record<string, FillCost> = {};
        for (const r of (c.data ?? []) as FillCost[]) m[r.filling_id] = r;
        setCosts(m);
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setLoading(false);
  }, [canCost]);
  useEffect(() => {
    load();
  }, [load]);

  const tracked = items.filter((i) => i.track_stock);
  const src = items.find((i) => i.variant_id === source) ?? null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    if (!source) return setFormErr("اختر الزيت السائب (المصدر).");
    const sq = num(srcQty);
    if (sq === null || sq <= 0) return setFormErr("اكتب كمية الزيت السائب المستخدمة.");
    if (src && sq > src.stock_qty) return setFormErr("الكمية أكبر من رصيد الزيت السائب المتاح.");
    const o = outs.filter((x) => x.variant || x.qty.trim());
    if (o.length === 0) return setFormErr("أضف عبوة واحدة على الأقل.");
    const payload: { variant_id: string; quantity: number }[] = [];
    for (const x of o) {
      const q = num(x.qty);
      if (!x.variant || q === null || q <= 0) return setFormErr("أكمل بيانات كل عبوة (الصنف والعدد).");
      if (x.variant === source) return setFormErr("لا يمكن أن تكون العبوة هي نفس المصدر.");
      payload.push({ variant_id: x.variant, quantity: q });
    }
    if (new Set(payload.map((p) => p.variant_id)).size !== payload.length) return setFormErr("لا تكرر نفس العبوة. اجمع الكميات في سطر واحد.");
    const ex = canCost ? num(extra) : null;
    if (canCost && extra.trim() !== "" && (ex === null || ex < 0)) return setFormErr("التكلفة الإضافية غير صحيحة.");
    if (!window.confirm(`تأكيد التعبئة: خصم ${formatNumber(sq)} من «${src?.name}» وإضافة ${payload.length} عبوة للمخزون؟`)) return;

    setBusy(true);
    const r = await rpc("record_filling", {
      p_source: source,
      p_source_qty: sq,
      p_outputs: payload,
      p_extra_cost: ex ?? 0,
      p_notes: notes.trim() || null,
      p_idem: idem.get(),
    });
    setBusy(false);
    if (!r.ok) return setFormErr(r.error);
    idem.reset();
    setSrcQty("");
    setOuts([{ key: Date.now(), variant: "", qty: "" }]);
    setExtra("");
    setNotes("");
    show("ok", "تم تسجيل التعبئة.");
    load();
  }

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <DataState loading={loading} error={error} onRetry={load}>
        {canAdjust && (
          <Card title="تسجيل تعبئة جديدة">
            {tracked.length === 0 ? (
              <p className="text-sm text-olive-800/75">لا توجد أصناف متابَع مخزونها. سجّل رصيدًا افتتاحيًا للزيت السائب والعبوات من صفحة المخزون أولًا.</p>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                {formErr && (
                  <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
                    {formErr}
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="الزيت السائب (المصدر)">
                    <select className="field" value={source} onChange={(e) => setSource(e.target.value)}>
                      <option value="">اختر الصنف</option>
                      {tracked.map((i) => (
                        <option key={i.variant_id} value={i.variant_id}>
                          {i.name} — متاح {formatQty(i.stock_qty, i.unit)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={`الكمية المستخدمة${src?.unit ? ` (${src.unit})` : ""}`} hint={src ? `الرصيد: ${formatQty(src.stock_qty, src.unit)}` : undefined}>
                    <input className="field" inputMode="decimal" value={srcQty} onChange={(e) => setSrcQty(e.target.value)} />
                  </Field>
                </div>

                <div className="space-y-3">
                  <p className="field-label">العبوات الناتجة</p>
                  {outs.map((o, idx) => (
                    <div key={o.key} className="flex flex-wrap items-end gap-3">
                      <Field label="الصنف" className="min-w-[200px] flex-1">
                        <select className="field" value={o.variant} onChange={(e) => setOuts((a) => a.map((x) => (x.key === o.key ? { ...x, variant: e.target.value } : x)))}>
                          <option value="">اختر العبوة</option>
                          {items
                            .filter((i) => i.variant_id !== source)
                            .map((i) => (
                              <option key={i.variant_id} value={i.variant_id}>
                                {i.name}
                              </option>
                            ))}
                        </select>
                      </Field>
                      <Field label="العدد" className="w-28">
                        <input className="field" inputMode="decimal" value={o.qty} onChange={(e) => setOuts((a) => a.map((x) => (x.key === o.key ? { ...x, qty: e.target.value } : x)))} />
                      </Field>
                      {outs.length > 1 && (
                        <button type="button" className="btn btn-outline btn-sm" aria-label={`حذف العبوة ${idx + 1}`} onClick={() => setOuts((a) => a.filter((x) => x.key !== o.key))}>
                          حذف
                        </button>
                      )}
                    </div>
                  ))}
                  {outs.length < 10 && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setOuts((a) => [...a, { key: Date.now(), variant: "", qty: "" }])}>
                      + إضافة عبوة
                    </button>
                  )}
                </div>

                {canCost && (
                  <Field label="تكلفة إضافية (زجاجات وأغطية...) — اختياري" hint="تُوزَّع على العبوات مع تكلفة الزيت المستخدم.">
                    <input className="field max-w-xs" inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} />
                  </Field>
                )}
                <Field label="ملاحظات (اختياري)">
                  <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
                </Field>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? "جارٍ التسجيل…" : "تسجيل التعبئة"}
                </button>
              </form>
            )}
          </Card>
        )}

        <Card title="سجل التعبئة">
          {fills.length === 0 ? (
            <p className="text-olive-800/70">لا توجد عمليات تعبئة بعد.</p>
          ) : (
            <ul className="divide-y divide-beige-200">
              {fills.map((f) => {
                const c = costs[f.id];
                return (
                  <li key={f.id} className="py-4 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <strong className="text-olive-900">تعبئة رقم {f.filling_no}</strong>
                      <span className="text-olive-800/60">{formatDate(f.created_at)}</span>
                    </div>
                    <p className="mt-1">
                      المصدر: {f.source_name} — {formatNumber(f.source_qty)}
                    </p>
                    <p>الناتج: {(f.filling_items ?? []).map((i) => `${i.variant_name} × ${formatNumber(i.quantity)}`).join("، ") || "—"}</p>
                    {canCost && (
                      <p className="text-olive-800/75">
                        التكلفة الإجمالية: {c && c.total_cost !== null ? formatPrice(c.total_cost) : "غير معروفة"}
                        {c && Number(c.extra_cost) > 0 ? ` (منها إضافية ${formatPrice(c.extra_cost)})` : ""}
                      </p>
                    )}
                    {(f.notes || f.user_name) && (
                      <p className="text-xs text-olive-800/60">
                        {f.notes}
                        {f.notes && f.user_name ? " — " : ""}
                        {f.user_name}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </DataState>
    </div>
  );
}
