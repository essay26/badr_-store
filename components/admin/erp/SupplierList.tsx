"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { rpc } from "@/lib/admin/rpc";
import { formatPrice } from "@/lib/format";
import { Card, Field, NoticeBar, nz, useNotice } from "../ui";
import { DataState, Stat, TableWrap, td, th } from "../DataState";

type Supplier = { id: string; name: string; phone: string | null; address: string | null; notes: string | null; is_active: boolean };
type Balance = { supplier_id: string; name: string; purchased: number; paid: number; balance: number };
const empty = { name: "", phone: "", address: "", notes: "" };

export function SupplierList({ canEdit, canBalances }: { canEdit: boolean; canBalances: boolean }) {
  const [rows, setRows] = useState<Supplier[]>([]);
  const [bal, setBal] = useState<Record<string, Balance>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [notice, show] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: err } = await getBrowserSupabase().from("suppliers").select("id, name, phone, address, notes, is_active").order("name");
    if (err) setError(friendlyError(err));
    else setRows((data ?? []) as Supplier[]);
    if (canBalances) {
      const r = await rpc<Balance[]>("supplier_balances");
      if (r.ok) setBal(Object.fromEntries((r.data ?? []).map((b) => [b.supplier_id, b])));
    }
    setLoading(false);
  }, [canBalances]);

  useEffect(() => {
    load();
  }, [load]);

  function startEdit(s: Supplier) {
    setEditId(s.id);
    setForm({ name: s.name, phone: s.phone ?? "", address: s.address ?? "", notes: s.notes ?? "" });
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) return show("err", "اكتب اسم المورد (حرفان على الأقل).");
    setBusy(true);
    const db = getBrowserSupabase();
    const payload = { name: form.name.trim(), phone: nz(form.phone), address: nz(form.address), notes: nz(form.notes) };
    const { error: err } = editId ? await db.from("suppliers").update(payload).eq("id", editId) : await db.from("suppliers").insert(payload);
    setBusy(false);
    if (err) return show("err", friendlyError(err));
    show("ok", editId ? "تم حفظ التعديل." : "تمت إضافة المورد.");
    setForm(empty);
    setEditId(null);
    setOpen(false);
    load();
  }

  async function toggle(s: Supplier) {
    const { error: err } = await getBrowserSupabase().from("suppliers").update({ is_active: !s.is_active }).eq("id", s.id);
    if (err) return show("err", friendlyError(err));
    load();
  }

  const shown = rows.filter((r) => showInactive || r.is_active);
  const totalOwed = Object.values(bal).reduce((a, b) => a + Number(b.balance || 0), 0);

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      {canBalances && !loading && !error && <Stat label="إجمالي المستحق للموردين" value={formatPrice(totalOwed)} tone={totalOwed > 0 ? "warn" : "good"} />}
      {canEdit && (
        <div>
          {!open ? (
            <button className="btn btn-primary" onClick={() => { setEditId(null); setForm(empty); setOpen(true); }}>
              إضافة مورد
            </button>
          ) : (
            <Card title={editId ? "تعديل مورد" : "مورد جديد"}>
              <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
                <Field label="الاسم *">
                  <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} />
                </Field>
                <Field label="الهاتف">
                  <input className="field" dir="ltr" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </Field>
                <Field label="العنوان" className="sm:col-span-2">
                  <input className="field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                </Field>
                <Field label="ملاحظات" className="sm:col-span-2">
                  <textarea className="field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                </Field>
                <div className="flex gap-3 sm:col-span-2">
                  <button className="btn btn-primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
                  <button type="button" className="btn btn-outline" onClick={() => { setOpen(false); setEditId(null); }}>إلغاء</button>
                </div>
              </form>
            </Card>
          )}
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> عرض الموقوفين
      </label>
      <DataState loading={loading} error={error} empty={shown.length === 0} emptyText="لا يوجد موردون بعد." onRetry={load}>
        <TableWrap>
          <thead>
            <tr>
              <th className={th}>المورد</th>
              <th className={th}>الهاتف</th>
              {canBalances && <th className={th}>إجمالي المشتريات</th>}
              {canBalances && <th className={th}>المدفوع</th>}
              {canBalances && <th className={th}>المستحق</th>}
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => {
              const b = bal[s.id];
              return (
                <tr key={s.id} className={s.is_active ? "" : "opacity-60"}>
                  <td className={td}>
                    <Link href={`/admin/suppliers/${s.id}`} className="font-medium text-olive-800 underline-offset-4 hover:underline">{s.name}</Link>
                    {!s.is_active && <span className="ms-2 text-xs text-red-700">موقوف</span>}
                  </td>
                  <td className={td} dir="ltr">{s.phone || "—"}</td>
                  {canBalances && <td className={td}>{b ? formatPrice(b.purchased) : "—"}</td>}
                  {canBalances && <td className={td}>{b ? formatPrice(b.paid) : "—"}</td>}
                  {canBalances && <td className={`${td} font-medium ${b && Number(b.balance) > 0 ? "text-red-700" : ""}`}>{b ? formatPrice(b.balance) : "—"}</td>}
                  <td className={td}>
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/admin/suppliers/${s.id}`} className="btn btn-outline btn-sm">فتح</Link>
                      {canEdit && <button className="btn btn-outline btn-sm" onClick={() => startEdit(s)}>تعديل</button>}
                      {canEdit && <button className="btn btn-outline btn-sm" onClick={() => toggle(s)}>{s.is_active ? "إيقاف" : "تفعيل"}</button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </DataState>
    </div>
  );
}
