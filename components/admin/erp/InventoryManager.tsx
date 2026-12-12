"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { rpc, num } from "@/lib/admin/rpc";
import { Card, Field, NoticeBar, Toggle, useNotice } from "@/components/admin/ui";
import { DataState, Stat, TableWrap, td, th } from "@/components/admin/DataState";
import { formatDate, formatNumber, formatPrice, formatQty } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import { loadInventory, MOVE_LABELS, type InvItem } from "./inventoryShared";
import { InventoryStocktake } from "./InventoryStocktake";

type Tab = "items" | "stocktake";

export function InventoryManager({ canAdjust, canCost }: { canAdjust: boolean; canCost: boolean }) {
  const [tab, setTab] = useState<Tab>("items");
  const [items, setItems] = useState<InvItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [history, setHistory] = useState<InvItem | null>(null);
  const [move, setMove] = useState<InvItem | null>(null);
  const [edit, setEdit] = useState<InvItem | null>(null);
  const [notice, show] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await loadInventory(canCost));
    } catch (e) {
      setError((e as Error).message);
    }
    setLoading(false);
  }, [canCost]);
  useEffect(() => {
    load();
  }, [load]);

  const isLow = (i: InvItem) => i.track_stock && i.stock_qty <= i.min_stock;
  const lowCount = items.filter(isLow).length;
  const trackedCount = items.filter((i) => i.track_stock).length;
  const stockValue = useMemo(() => {
    if (!canCost) return null;
    const tracked = items.filter((i) => i.track_stock && i.stock_qty > 0);
    if (tracked.some((i) => i.cost === null)) return null;
    return tracked.reduce((s, i) => s + i.stock_qty * (i.cost ?? 0), 0);
  }, [items, canCost]);

  const shown = items.filter((i) => (!onlyLow || isLow(i)) && (q.trim() === "" || `${i.name} ${i.sku ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <div className="flex gap-2 border-b border-beige-200">
        {([["items", "الأصناف"], ["stocktake", "الجرد"]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-medium ${tab === k ? "border-b-2 border-olive-700 text-olive-900" : "text-olive-800/60"}`}>
            {l}
          </button>
        ))}
      </div>

      {tab === "stocktake" ? (
        <InventoryStocktake canAdjust={canAdjust} onApplied={load} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="أصناف متابَع مخزونها" value={formatNumber(trackedCount)} />
            <Stat label="أصناف تحت الحد الأدنى" value={formatNumber(lowCount)} tone={lowCount ? "warn" : "good"} />
            {canCost && <Stat label="قيمة المخزون (بالتكلفة)" value={stockValue === null ? "غير معروفة" : formatPrice(stockValue)} hint={stockValue === null ? "بعض الأصناف بدون تكلفة" : undefined} />}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <input className="field max-w-xs" placeholder="بحث بالاسم أو الكود" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
            <Toggle checked={onlyLow} onChange={setOnlyLow} label="النواقص فقط" />
          </div>

          <DataState loading={loading} error={error} empty={shown.length === 0} emptyText="لا توجد أصناف مطابقة." onRetry={load}>
            <TableWrap>
              <thead>
                <tr>
                  <th className={th}>الصنف</th>
                  <th className={th}>الكود</th>
                  <th className={th}>الرصيد</th>
                  <th className={th}>الحد الأدنى</th>
                  <th className={th}>الحالة</th>
                  {canCost && <th className={th}>متوسط التكلفة</th>}
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.variant_id}>
                    <td className={`${td} font-medium text-olive-900`}>{i.name}</td>
                    <td className={td}>{i.sku || "—"}</td>
                    <td className={td}>{i.track_stock ? formatQty(i.stock_qty, i.unit) : <span className="text-olive-800/50">غير متابَع</span>}</td>
                    <td className={td}>{formatNumber(i.min_stock)}</td>
                    <td className={td}>
                      {!i.track_stock ? <span className="text-olive-800/50">—</span> : isLow(i) ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">{i.stock_qty <= 0 ? "نفد" : "ناقص"}</span> : <span className="rounded-full bg-olive-50 px-2 py-0.5 text-xs text-olive-700">متوفر</span>}
                    </td>
                    {canCost && <td className={td}>{i.cost === null ? "غير معروفة" : formatPrice(i.cost)}</td>}
                    <td className={td}>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setHistory(i)}>
                          السجل
                        </button>
                        {canAdjust && (
                          <>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setMove(i)}>
                              حركة
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEdit(i)}>
                              إعدادات
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </DataState>
        </>
      )}

      {history && <HistoryModal item={history} canCost={canCost} onClose={() => setHistory(null)} />}
      {move && (
        <MoveModal
          item={move}
          canCost={canCost}
          onClose={() => setMove(null)}
          onDone={(m) => {
            setMove(null);
            show("ok", m);
            load();
          }}
        />
      )}
      {edit && (
        <SettingsModal
          item={edit}
          onClose={() => setEdit(null)}
          onDone={(m) => {
            setEdit(null);
            show("ok", m);
            load();
          }}
        />
      )}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-cream-50 p-5 sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="font-display text-xl text-olive-900">{title}</h2>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            إغلاق
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

type Mv = { id: string; movement_type: string; quantity: number | string; balance_after: number | string; reason: string | null; user_name: string | null; created_at: string };

function HistoryModal({ item, canCost, onClose }: { item: InvItem; canCost: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<Mv[]>([]);
  const [costs, setCosts] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const db = getBrowserSupabase();
      const { data, error: e } = await db
        .from("stock_movements")
        .select("id, movement_type, quantity, balance_after, reason, user_name, created_at")
        .eq("variant_id", item.variant_id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (e) {
        setError(friendlyError(e));
        setLoading(false);
        return;
      }
      const list = (data ?? []) as Mv[];
      setRows(list);
      if (canCost && list.length) {
        const c = await db.from("stock_movement_costs").select("movement_id, unit_cost").in("movement_id", list.map((r) => r.id));
        const m: Record<string, number | null> = {};
        for (const r of (c.data ?? []) as { movement_id: string; unit_cost: number | string | null }[]) m[r.movement_id] = r.unit_cost === null ? null : Number(r.unit_cost);
        setCosts(m);
      }
      setLoading(false);
    })();
  }, [item.variant_id, canCost]);

  return (
    <Modal title={`سجل حركة: ${item.name}`} onClose={onClose}>
      <DataState loading={loading} error={error} empty={rows.length === 0} emptyText="لا توجد حركات لهذا الصنف.">
        <TableWrap>
          <thead>
            <tr>
              <th className={th}>التاريخ</th>
              <th className={th}>النوع</th>
              <th className={th}>الكمية</th>
              <th className={th}>الرصيد بعد</th>
              {canCost && <th className={th}>تكلفة الوحدة</th>}
              <th className={th}>السبب / المستخدم</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const q = Number(r.quantity);
              return (
                <tr key={r.id}>
                  <td className={td}>{formatDate(r.created_at)}</td>
                  <td className={td}>{MOVE_LABELS[r.movement_type] ?? r.movement_type}</td>
                  <td className={`${td} font-medium ${q > 0 ? "text-olive-700" : "text-red-700"}`} dir="ltr">
                    {q > 0 ? "+" : ""}
                    {formatNumber(q)}
                  </td>
                  <td className={td}>{formatQty(Number(r.balance_after), item.unit)}</td>
                  {canCost && <td className={td}>{costs[r.id] === undefined || costs[r.id] === null ? "—" : formatPrice(costs[r.id])}</td>}
                  <td className={td}>
                    {r.reason || "—"}
                    {r.user_name && <span className="block text-xs text-olive-800/60">{r.user_name}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
        <p className="mt-2 text-xs text-olive-800/60">آخر 100 حركة.</p>
      </DataState>
    </Modal>
  );
}

const MOVE_TYPES = [
  { v: "opening", l: "رصيد افتتاحي (إضافة)" },
  { v: "adjust_in", l: "تسوية بالزيادة" },
  { v: "adjust_out", l: "تسوية بالنقص" },
  { v: "damage", l: "تالف" },
];

function MoveModal({ item, canCost, onClose, onDone }: { item: InvItem; canCost: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [type, setType] = useState("adjust_in");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isIn = type === "opening" || type === "adjust_in";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const q = num(qty);
    if (q === null || q <= 0) return setErr("اكتب كمية أكبر من صفر.");
    if (reason.trim().length < 2) return setErr("اكتب سببًا واضحًا للعملية.");
    const c = canCost && isIn ? num(cost) : null;
    if (c !== null && c < 0) return setErr("سعر الشراء غير صحيح.");
    if (!window.confirm(`تأكيد: ${MOVE_LABELS[type]} بكمية ${formatNumber(q)} للصنف «${item.name}»؟`)) return;
    setBusy(true);
    const r = await rpc("stock_move", { p_variant: item.variant_id, p_type: type, p_qty: q, p_reason: reason.trim(), p_unit_cost: c });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    onDone("تم تسجيل الحركة.");
  }

  return (
    <Modal title={`حركة مخزون: ${item.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-olive-800/75">الرصيد الحالي: {item.track_stock ? formatQty(item.stock_qty, item.unit) : "غير متابَع (سيبدأ التتبع بعد أول حركة)"}</p>
        {err && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {err}
          </p>
        )}
        <Field label="نوع الحركة">
          <select className="field" value={type} onChange={(e) => setType(e.target.value)}>
            {MOVE_TYPES.map((t) => (
              <option key={t.v} value={t.v}>
                {t.l}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`الكمية${item.unit ? ` (${item.unit})` : ""}`}>
          <input className="field" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required />
        </Field>
        {canCost && isIn && (
          <Field label="سعر شراء الوحدة (اختياري)" hint="يُستخدم لحساب متوسط التكلفة. اتركه فارغًا إن كان غير معروف.">
            <input className="field" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
          </Field>
        )}
        <Field label="السبب (إجباري)">
          <input className="field" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} required />
        </Field>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "جارٍ الحفظ…" : "تسجيل الحركة"}
        </button>
      </form>
    </Modal>
  );
}

function SettingsModal({ item, onClose, onDone }: { item: InvItem; onClose: () => void; onDone: (msg: string) => void }) {
  const [sku, setSku] = useState(item.sku ?? "");
  const [min, setMin] = useState(String(item.min_stock));
  const [track, setTrack] = useState(item.track_stock);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const m = num(min);
    if (m === null || m < 0) return setErr("الحد الأدنى غير صحيح.");
    setBusy(true);
    const { error } = await getBrowserSupabase()
      .from("inventory")
      .update({ sku: sku.trim() === "" ? null : sku.trim(), min_stock: m, track_stock: track })
      .eq("variant_id", item.variant_id);
    setBusy(false);
    if (error) return setErr(error.message?.includes("inventory_sku_key") ? "هذا الكود مستخدم لصنف آخر." : friendlyError(error));
    onDone("تم حفظ الإعدادات.");
  }

  return (
    <Modal title={`إعدادات: ${item.name}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {err && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {err}
          </p>
        )}
        <Field label="كود الصنف (SKU)">
          <input className="field" value={sku} onChange={(e) => setSku(e.target.value)} maxLength={60} />
        </Field>
        <Field label="الحد الأدنى للتنبيه">
          <input className="field" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
        </Field>
        <Toggle checked={track} onChange={setTrack} label="متابعة المخزون (يمنع البيع عند نفاد الرصيد)" />
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "جارٍ الحفظ…" : "حفظ"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
