"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { methodLabel } from "@/lib/admin/labels";
import { num, rpc, useIdemKey } from "@/lib/admin/rpc";
import { formatPrice } from "@/lib/format";
import { Card, Field, NoticeBar, nz, useNotice } from "../ui";
import { DataState, Stat, TableWrap, td, th } from "../DataState";
import { MethodSelect, daysAgo, todayCairo } from "./PurchaseShared";

type Cat = { id: string; name_ar: string; is_active: boolean };
type Exp = { id: string; amount: number; expense_date: string; description: string | null; method: string; user_name: string | null; category_id: string; expense_categories: { name_ar: string } | null };
const LIMIT = 1000;

export function ExpenseManager({ canCreate, canManage }: { canCreate: boolean; canManage: boolean }) {
  const [cats, setCats] = useState<Cat[]>([]);
  const [rows, setRows] = useState<Exp[]>([]);
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(todayCairo());
  const [catFilter, setCatFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, show] = useNotice();

  const [cat, setCat] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayCairo());
  const [desc, setDesc] = useState("");
  const [method, setMethod] = useState("cash");
  const [busy, setBusy] = useState(false);
  const idem = useIdemKey();

  const [newCat, setNewCat] = useState("");
  const [editCat, setEditCat] = useState<{ id: string; name: string } | null>(null);

  const loadCats = useCallback(async () => {
    const { data } = await getBrowserSupabase().from("expense_categories").select("id, name_ar, is_active").order("name_ar");
    setCats((data ?? []) as Cat[]);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    let q = getBrowserSupabase()
      .from("expenses")
      .select("id, amount, expense_date, description, method, user_name, category_id, expense_categories(name_ar)")
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(LIMIT);
    if (from) q = q.gte("expense_date", from);
    if (to) q = q.lte("expense_date", to);
    if (catFilter) q = q.eq("category_id", catFilter);
    const { data, error: err } = await q;
    if (err) setError(friendlyError(err));
    else setRows((data ?? []) as unknown as Exp[]);
    setLoading(false);
  }, [from, to, catFilter]);

  useEffect(() => { loadCats(); }, [loadCats]);
  useEffect(() => { load(); }, [load]);

  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.expense_categories?.name_ar ?? "—", (m.get(r.expense_categories?.name_ar ?? "—") ?? 0) + Number(r.amount)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const total = rows.reduce((a, r) => a + Number(r.amount), 0);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const a = num(amount);
    if (!cat) return show("err", "اختر بند المصروف.");
    if (a === null || a <= 0) return show("err", "اكتب مبلغًا صحيحًا.");
    if (!window.confirm(`تسجيل مصروف ${formatPrice(a)} ؟`)) return;
    setBusy(true);
    const r = await rpc("record_expense", { p_category: cat, p_amount: a, p_date: date || null, p_description: nz(desc), p_method: method, p_idem: idem.get() });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    idem.reset();
    show("ok", "تم تسجيل المصروف.");
    setAmount("");
    setDesc("");
    load();
  }

  async function addCat() {
    if (newCat.trim().length < 2) return show("err", "اسم البند حرفان على الأقل.");
    const { error: err } = await getBrowserSupabase().from("expense_categories").insert({ name_ar: newCat.trim() });
    if (err) return show("err", friendlyError(err));
    setNewCat("");
    show("ok", "تمت إضافة البند.");
    loadCats();
  }

  async function saveCat() {
    if (!editCat) return;
    if (editCat.name.trim().length < 2) return show("err", "اسم البند حرفان على الأقل.");
    const { error: err } = await getBrowserSupabase().from("expense_categories").update({ name_ar: editCat.name.trim() }).eq("id", editCat.id);
    if (err) return show("err", friendlyError(err));
    setEditCat(null);
    loadCats();
  }

  async function toggleCat(c: Cat) {
    const { error: err } = await getBrowserSupabase().from("expense_categories").update({ is_active: !c.is_active }).eq("id", c.id);
    if (err) return show("err", friendlyError(err));
    loadCats();
  }

  const activeCats = cats.filter((c) => c.is_active);

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      {canCreate && (
        <Card title="تسجيل مصروف">
          <form onSubmit={add} className="grid gap-4 sm:grid-cols-4">
            <Field label="البند *">
              <select className="field" value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">اختر البند</option>
                {activeCats.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
              </select>
            </Field>
            <Field label="المبلغ *"><input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <Field label="التاريخ"><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="طريقة الدفع"><MethodSelect value={method} onChange={setMethod} /></Field>
            <Field label="الوصف" className="sm:col-span-4"><input className="field" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
            <div className="sm:col-span-4"><button className="btn btn-primary" disabled={busy}>{busy ? "جارٍ التسجيل…" : "تسجيل المصروف"}</button></div>
          </form>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" />
        <input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" />
        <select className="field" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="البند">
          <option value="">كل البنود</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
        </select>
      </div>

      <DataState loading={loading} error={error} empty={rows.length === 0} emptyText="لا توجد مصروفات في هذه الفترة." onRetry={load}>
        {rows.length >= LIMIT && <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">تم عرض أول {LIMIT} مصروف فقط؛ ضيّق الفترة للحصول على إجمالي دقيق.</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="إجمالي المصروفات" value={formatPrice(total)} />
          {byCat.slice(0, 2).map(([n, v]) => <Stat key={n} label={n} value={formatPrice(v)} />)}
        </div>
        <Card title="الإجمالي حسب البند" className="mt-6">
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {byCat.map(([n, v]) => <li key={n} className="flex justify-between border-b border-beige-200 pb-1"><span>{n}</span><span className="font-medium">{formatPrice(v)}</span></li>)}
          </ul>
        </Card>
        <div className="mt-6">
          <TableWrap>
            <thead><tr><th className={th}>التاريخ</th><th className={th}>البند</th><th className={th}>المبلغ</th><th className={th}>الطريقة</th><th className={th}>الوصف</th><th className={th}>بواسطة</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={td}>{r.expense_date}</td>
                  <td className={td}>{r.expense_categories?.name_ar ?? "—"}</td>
                  <td className={td}>{formatPrice(r.amount)}</td>
                  <td className={td}>{methodLabel(r.method)}</td>
                  <td className={td}>{r.description || "—"}</td>
                  <td className={td}>{r.user_name || "—"}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
      </DataState>

      {(canCreate || canManage) && (
        <Card title="بنود المصروفات">
          <div className="mb-4 flex flex-wrap gap-3">
            {canCreate && (
              <>
                <input className="field max-w-xs" placeholder="بند جديد" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
                <button className="btn btn-outline btn-sm" onClick={addCat}>إضافة بند</button>
              </>
            )}
          </div>
          <ul className="space-y-2">
            {cats.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 text-sm">
                {editCat?.id === c.id ? (
                  <>
                    <input className="field max-w-xs" value={editCat.name} onChange={(e) => setEditCat({ id: c.id, name: e.target.value })} />
                    <button className="btn btn-primary btn-sm" onClick={saveCat}>حفظ</button>
                    <button className="btn btn-outline btn-sm" onClick={() => setEditCat(null)}>إلغاء</button>
                  </>
                ) : (
                  <>
                    <span className={c.is_active ? "" : "text-olive-800/50 line-through"}>{c.name_ar}</span>
                    {canManage && <button className="btn btn-outline btn-sm" onClick={() => setEditCat({ id: c.id, name: c.name_ar })}>تعديل</button>}
                    {canManage && <button className="btn btn-outline btn-sm" onClick={() => toggleCat(c)}>{c.is_active ? "إيقاف" : "تفعيل"}</button>}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
