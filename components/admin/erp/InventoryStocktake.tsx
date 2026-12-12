"use client";

import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { rpc, num } from "@/lib/admin/rpc";
import { Card, ConfirmButton, Field, NoticeBar, useNotice } from "@/components/admin/ui";
import { DataState, TableWrap, td, th } from "@/components/admin/DataState";
import { formatDate, formatNumber } from "@/lib/format";
import { friendlyError } from "@/lib/errors";

type St = { id: string; stocktake_no: number; status: "draft" | "completed" | "cancelled"; notes: string | null; created_by_name: string | null; created_at: string; completed_at: string | null; completed_by_name: string | null };
type It = { id: string; variant_id: string | null; variant_name: string; unit: string | null; system_qty: number | string; counted_qty: number | string | null; difference: number | string | null; applied: boolean };

const STATUS: Record<string, string> = { draft: "مفتوح", completed: "مكتمل", cancelled: "ملغي" };

export function InventoryStocktake({ canAdjust, onApplied }: { canAdjust: boolean; onApplied: () => void }) {
  const [list, setList] = useState<St[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [items, setItems] = useState<It[]>([]);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const [notice, show] = useNotice();

  const loadItems = useCallback(async (id: string) => {
    const { data, error: e } = await getBrowserSupabase()
      .from("stocktake_items")
      .select("id, variant_id, variant_name, unit, system_qty, counted_qty, difference, applied")
      .eq("stocktake_id", id)
      .order("variant_name")
      .limit(2000);
    if (e) {
      setError(friendlyError(e));
      return;
    }
    const rows = (data ?? []) as It[];
    setItems(rows);
    const inp: Record<string, string> = {};
    for (const r of rows) inp[r.id] = r.counted_qty === null ? "" : String(Number(r.counted_qty));
    setInputs(inp);
  }, []);

  const load = useCallback(
    async (pick?: string | null) => {
      setLoading(true);
      setError(null);
      const { data, error: e } = await getBrowserSupabase()
        .from("stocktakes")
        .select("id, stocktake_no, status, notes, created_by_name, created_at, completed_at, completed_by_name")
        .order("created_at", { ascending: false })
        .limit(30);
      if (e) {
        setError(friendlyError(e));
        setLoading(false);
        return;
      }
      const rows = (data ?? []) as St[];
      setList(rows);
      const id = pick ?? rows.find((r) => r.status === "draft")?.id ?? null;
      setSelId(id);
      if (id) await loadItems(id);
      else setItems([]);
      setLoading(false);
    },
    [loadItems]
  );
  useEffect(() => {
    load();
  }, [load]);

  const sel = list.find((s) => s.id === selId) ?? null;
  const open = sel?.status === "draft";
  const hasDraft = list.some((s) => s.status === "draft");

  async function start() {
    setBusy(true);
    const r = await rpc("stocktake_start", { p_notes: notes.trim() || null, p_variant_ids: null });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    setNotes("");
    show("ok", "تم بدء الجرد.");
    load(typeof r.data === "string" ? r.data : null);
  }

  async function saveCount(it: It) {
    if (!sel || !it.variant_id || !open) return;
    const raw = inputs[it.id] ?? "";
    const v = raw.trim() === "" ? null : num(raw);
    if (raw.trim() !== "" && (v === null || v < 0)) return show("err", "الكمية المعدودة غير صحيحة.");
    const prev = it.counted_qty === null ? null : Number(it.counted_qty);
    if (v === prev) return;
    const r = await rpc("stocktake_count", { p_stocktake: sel.id, p_variant: it.variant_id, p_counted: v });
    if (!r.ok) return show("err", r.error);
    setItems((arr) => arr.map((x) => (x.id === it.id ? { ...x, counted_qty: v, difference: v === null ? null : v - Number(x.system_qty) } : x)));
  }

  async function complete() {
    if (!sel) return;
    setBusy(true);
    const r = await rpc<{ adjusted: number; uncounted: number }>("stocktake_complete", { p_stocktake: sel.id });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    show("ok", `اكتمل الجرد. تم تعديل ${formatNumber(r.data?.adjusted ?? 0)} صنف، وتُرك ${formatNumber(r.data?.uncounted ?? 0)} صنف بدون عدّ.`);
    onApplied();
    load(sel.id);
  }

  async function cancel() {
    if (!sel) return;
    setBusy(true);
    const r = await rpc("stocktake_cancel", { p_stocktake: sel.id });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    show("ok", "تم إلغاء الجرد.");
    load(null);
  }

  const uncounted = items.filter((i) => i.counted_qty === null).length;
  const diffs = items.filter((i) => i.difference !== null && Number(i.difference) !== 0).length;

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <DataState loading={loading} error={error} onRetry={() => load(selId)}>
        {canAdjust && !hasDraft && (
          <Card title="بدء جرد جديد">
            <p className="mb-3 text-sm text-olive-800/75">يُسجَّل رصيد النظام الحالي لكل الأصناف المتابَع مخزونها، ثم تُدخل الكميات الفعلية.</p>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="ملاحظات (اختياري)" className="min-w-[220px] flex-1">
                <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} />
              </Field>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={start}>
                بدء الجرد
              </button>
            </div>
          </Card>
        )}

        {sel && (
          <Card title={`جرد رقم ${sel.stocktake_no} — ${STATUS[sel.status]}`}>
            <p className="mb-4 text-xs text-olive-800/60">
              بدأ {formatDate(sel.created_at)}
              {sel.created_by_name ? ` بواسطة ${sel.created_by_name}` : ""}
              {sel.notes ? ` — ${sel.notes}` : ""}
              {sel.completed_at ? ` — انتهى ${formatDate(sel.completed_at)}` : ""}
            </p>
            <TableWrap>
              <thead>
                <tr>
                  <th className={th}>الصنف</th>
                  <th className={th}>رصيد النظام</th>
                  <th className={th}>الكمية الفعلية</th>
                  <th className={th}>الفرق</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const d = i.difference === null ? null : Number(i.difference);
                  return (
                    <tr key={i.id}>
                      <td className={td}>{i.variant_name}</td>
                      <td className={td}>
                        {formatNumber(i.system_qty)} {i.unit ?? ""}
                      </td>
                      <td className={td}>
                        {open && canAdjust ? (
                          <input
                            className="field w-28"
                            inputMode="decimal"
                            value={inputs[i.id] ?? ""}
                            onChange={(e) => setInputs((m) => ({ ...m, [i.id]: e.target.value }))}
                            onBlur={() => saveCount(i)}
                            aria-label={`الكمية الفعلية: ${i.variant_name}`}
                          />
                        ) : i.counted_qty === null ? (
                          "لم يُعدّ"
                        ) : (
                          formatNumber(i.counted_qty)
                        )}
                      </td>
                      <td className={`${td} font-medium ${d === null || d === 0 ? "" : d > 0 ? "text-olive-700" : "text-red-700"}`} dir="ltr">
                        {d === null ? "—" : `${d > 0 ? "+" : ""}${formatNumber(d)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
            {open && (
              <>
                <p className="mt-3 text-sm text-olive-800/75">
                  فروقات: {formatNumber(diffs)} — لم يُعدّ بعد: {formatNumber(uncounted)} (الأصناف غير المعدودة لن تتغير).
                </p>
                {canAdjust && (
                  <div className="mt-4 flex flex-wrap gap-3">
                    <ConfirmButton
                      className="btn btn-primary"
                      disabled={busy}
                      message={`إنهاء الجرد سيعدّل الأرصدة حسب الفروقات (${diffs} صنف) ولا يمكن التراجع. متابعة؟`}
                      onConfirm={complete}
                    >
                      إنهاء الجرد وتطبيق الفروقات
                    </ConfirmButton>
                    <ConfirmButton className="btn btn-danger" disabled={busy} message="إلغاء هذا الجرد بدون تعديل أي رصيد؟" onConfirm={cancel}>
                      إلغاء الجرد
                    </ConfirmButton>
                  </div>
                )}
              </>
            )}
          </Card>
        )}

        {list.length > 0 && (
          <Card title="الجرد السابق">
            <ul className="divide-y divide-beige-200 text-sm">
              {list.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    جرد رقم {s.stocktake_no} — {STATUS[s.status]} — {formatDate(s.created_at)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={async () => {
                      setSelId(s.id);
                      await loadItems(s.id);
                    }}
                  >
                    عرض
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </DataState>
    </div>
  );
}
