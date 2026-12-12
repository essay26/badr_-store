"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { methodLabel } from "@/lib/admin/labels";
import { num, rpc } from "@/lib/admin/rpc";
import { formatDate, formatPrice } from "@/lib/format";
import { Card, Field, NoticeBar, useNotice } from "../ui";
import { DataState, Stat, TableWrap, td, th } from "../DataState";
import { daysAgo, todayCairo } from "./PurchaseShared";

type Pos = { method: string; received: number; refunded: number; suppliers: number; expenses: number; net: number };
type Move = { key: string; at: string; day: string; type: string; label: string; method: string; amount: number; sign: 1 | -1 };
type Cp = { id: string; receipt_no: number; kind: string; amount: number; method: string; paid_at: string; customers: { full_name: string } | null };
type Sp = { id: string; amount: number; method: string; paid_at: string; suppliers: { name: string } | null };
type Ex = { id: string; amount: number; method: string; expense_date: string; description: string | null; expense_categories: { name_ar: string } | null };
const LIMIT = 1000;

const cairoDay = (iso: string) => {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(iso)); } catch { return iso.slice(0, 10); }
};

export function TreasuryView({ isOwner }: { isOwner: boolean }) {
  const [pos, setPos] = useState<Pos[]>([]);
  const [opening, setOpening] = useState<{ opening_balance: number; opening_date: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(todayCairo());
  const [moves, setMoves] = useState<Move[]>([]);
  const [mLoading, setMLoading] = useState(true);
  const [mError, setMError] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [edit, setEdit] = useState(false);
  const [ob, setOb] = useState("");
  const [od, setOd] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, show] = useNotice();

  const loadPos = useCallback(async () => {
    setLoading(true);
    setError("");
    const r = await rpc<Pos[]>("cash_position");
    if (r.ok) setPos(r.data ?? []);
    else setError(r.error);
    const { data } = await getBrowserSupabase().from("finance_settings").select("opening_balance, opening_date").eq("id", 1).maybeSingle();
    setOpening((data as { opening_balance: number; opening_date: string | null } | null) ?? null);
    setLoading(false);
  }, []);

  const loadMoves = useCallback(async () => {
    setMLoading(true);
    setMError("");
    const db = getBrowserSupabase();
    const start = new Date(`${from}T00:00:00+02:00`).toISOString();
    const end = new Date(new Date(`${to}T00:00:00+02:00`).getTime() + 86400000).toISOString();
    const [a, b, c] = await Promise.all([
      db.from("customer_payments").select("id, receipt_no, kind, amount, method, paid_at, customers(full_name)").gte("paid_at", start).lt("paid_at", end).order("paid_at", { ascending: false }).limit(LIMIT),
      db.from("supplier_payments").select("id, amount, method, paid_at, suppliers(name)").gte("paid_at", start).lt("paid_at", end).order("paid_at", { ascending: false }).limit(LIMIT),
      db.from("expenses").select("id, amount, method, expense_date, description, expense_categories(name_ar)").gte("expense_date", from).lte("expense_date", to).order("expense_date", { ascending: false }).limit(LIMIT),
    ]);
    const err = a.error || b.error || c.error;
    if (err) {
      setMError(friendlyError(err));
      setMLoading(false);
      return;
    }
    const out: Move[] = [];
    ((a.data ?? []) as unknown as Cp[]).forEach((x) =>
      out.push({ key: "c" + x.id, at: x.paid_at, day: cairoDay(x.paid_at), type: x.kind === "refund" ? "رد للعميل" : "دفعة عميل", label: `${x.customers?.full_name ?? "عميل"} - إيصال ${x.receipt_no}`, method: x.method, amount: Number(x.amount), sign: x.kind === "refund" ? -1 : 1 }),
    );
    ((b.data ?? []) as unknown as Sp[]).forEach((x) =>
      out.push({ key: "s" + x.id, at: x.paid_at, day: cairoDay(x.paid_at), type: "دفعة مورد", label: x.suppliers?.name ?? "مورد", method: x.method, amount: Number(x.amount), sign: -1 }),
    );
    ((c.data ?? []) as unknown as Ex[]).forEach((x) =>
      out.push({ key: "e" + x.id, at: x.expense_date, day: x.expense_date, type: "مصروف", label: `${x.expense_categories?.name_ar ?? ""}${x.description ? " - " + x.description : ""}`, method: x.method, amount: Number(x.amount), sign: -1 }),
    );
    out.sort((p, q) => (q.day === p.day ? q.at.localeCompare(p.at) : q.day.localeCompare(p.day)));
    setTruncated((a.data?.length ?? 0) >= LIMIT || (b.data?.length ?? 0) >= LIMIT || (c.data?.length ?? 0) >= LIMIT);
    setMoves(out);
    setMLoading(false);
  }, [from, to]);

  useEffect(() => { loadPos(); }, [loadPos]);
  useEffect(() => { loadMoves(); }, [loadMoves]);

  const daily = useMemo(() => {
    const m = new Map<string, { in: number; out: number }>();
    moves.forEach((x) => {
      const d = m.get(x.day) ?? { in: 0, out: 0 };
      if (x.sign > 0) d.in += x.amount; else d.out += x.amount;
      m.set(x.day, d);
    });
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [moves]);

  const total = pos.find((p) => p.method === "total");

  async function saveOpening(e: React.FormEvent) {
    e.preventDefault();
    const v = num(ob);
    if (v === null || v < 0) return show("err", "اكتب رصيدًا صحيحًا.");
    if (!window.confirm("تغيير الرصيد الافتتاحي سيغيّر رصيد الخزينة. متابعة؟")) return;
    setSaving(true);
    const { error: err } = await getBrowserSupabase().from("finance_settings").update({ opening_balance: v, opening_date: od || null }).eq("id", 1);
    setSaving(false);
    if (err) return show("err", friendlyError(err));
    show("ok", "تم حفظ الرصيد الافتتاحي.");
    setEdit(false);
    loadPos();
  }

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      <DataState loading={loading} error={error} onRetry={loadPos}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="إجمالي رصيد الخزينة" value={total ? formatPrice(total.net) : "—"} tone={total && Number(total.net) < 0 ? "warn" : "good"} />
          <Stat label="الرصيد الافتتاحي (نقدًا)" value={opening ? formatPrice(opening.opening_balance) : "—"} hint={opening?.opening_date ? `من ${opening.opening_date}` : "بدون تاريخ بداية"} />
          <Stat label="إجمالي الوارد" value={total ? formatPrice(total.received) : "—"} />
        </div>
        <div className="mt-6">
          <TableWrap>
            <thead><tr><th className={th}>الطريقة</th><th className={th}>مقبوضات</th><th className={th}>مردودات للعملاء</th><th className={th}>مدفوع للموردين</th><th className={th}>مصروفات</th><th className={th}>الصافي</th></tr></thead>
            <tbody>
              {pos.map((p) => (
                <tr key={p.method} className={p.method === "total" ? "bg-beige-100 font-medium" : ""}>
                  <td className={td}>{p.method === "total" ? "الإجمالي" : methodLabel(p.method)}</td>
                  <td className={td}>{formatPrice(p.received)}</td>
                  <td className={td}>{formatPrice(p.refunded)}</td>
                  <td className={td}>{formatPrice(p.suppliers)}</td>
                  <td className={td}>{formatPrice(p.expenses)}</td>
                  <td className={td}>{formatPrice(p.net)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <p className="mt-2 text-xs text-olive-800/60">الأرقام محسوبة من تاريخ الرصيد الافتتاحي. الرصيد الافتتاحي يُضاف إلى النقدي فقط.</p>
        </div>
        {isOwner && (
          <div className="mt-4">
            {!edit ? (
              <button className="btn btn-outline btn-sm" onClick={() => { setOb(String(opening?.opening_balance ?? 0)); setOd(opening?.opening_date ?? ""); setEdit(true); }}>تعديل الرصيد الافتتاحي</button>
            ) : (
              <Card title="الرصيد الافتتاحي">
                <form onSubmit={saveOpening} className="grid gap-4 sm:grid-cols-3">
                  <Field label="الرصيد"><input className="field" inputMode="decimal" value={ob} onChange={(e) => setOb(e.target.value)} /></Field>
                  <Field label="تاريخ البداية"><input type="date" className="field" value={od} onChange={(e) => setOd(e.target.value)} /></Field>
                  <div className="flex items-end gap-3">
                    <button className="btn btn-primary" disabled={saving}>{saving ? "جارٍ الحفظ…" : "حفظ"}</button>
                    <button type="button" className="btn btn-outline" onClick={() => setEdit(false)}>إلغاء</button>
                  </div>
                </form>
              </Card>
            )}
          </div>
        )}
      </DataState>

      <Card title="حركة الخزينة">
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Field label="من"><input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى"><input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <DataState loading={mLoading} error={mError} empty={moves.length === 0} emptyText="لا توجد حركات في هذه الفترة." onRetry={loadMoves}>
          {truncated && <p className="mb-3 rounded-xl bg-amber-100 p-3 text-sm text-amber-900">تم عرض أول {LIMIT} حركة من كل نوع فقط؛ ضيّق الفترة.</p>}
          <h3 className="mb-2 font-display text-lg">الملخص اليومي</h3>
          <TableWrap>
            <thead><tr><th className={th}>اليوم</th><th className={th}>وارد</th><th className={th}>صادر</th><th className={th}>الصافي</th></tr></thead>
            <tbody>
              {daily.map(([d, v]) => (
                <tr key={d}><td className={td}>{d}</td><td className={td}>{formatPrice(v.in)}</td><td className={td}>{formatPrice(v.out)}</td><td className={`${td} font-medium ${v.in - v.out < 0 ? "text-red-700" : ""}`}>{formatPrice(v.in - v.out)}</td></tr>
              ))}
            </tbody>
          </TableWrap>
          <h3 className="mb-2 mt-6 font-display text-lg">التفاصيل</h3>
          <TableWrap>
            <thead><tr><th className={th}>التاريخ</th><th className={th}>النوع</th><th className={th}>البيان</th><th className={th}>الطريقة</th><th className={th}>المبلغ</th></tr></thead>
            <tbody>
              {moves.map((m) => (
                <tr key={m.key}>
                  <td className={td}>{m.type === "مصروف" ? m.day : formatDate(m.at)}</td>
                  <td className={td}>{m.type}</td>
                  <td className={td}>{m.label}</td>
                  <td className={td}>{methodLabel(m.method)}</td>
                  <td className={`${td} font-medium ${m.sign > 0 ? "text-olive-700" : "text-red-700"}`}>{m.sign > 0 ? "+" : "-"}{formatPrice(m.amount)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </DataState>
      </Card>
    </div>
  );
}
