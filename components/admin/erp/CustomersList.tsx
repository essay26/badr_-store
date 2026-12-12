"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { rpc } from "@/lib/admin/rpc";
import { formatPrice } from "@/lib/format";
import { DataState, TableWrap, th, td, Stat } from "@/components/admin/DataState";
import { NoticeBar, useNotice } from "@/components/admin/ui";
import { CustomerForm, type CustomerRow } from "./CustomerForm";

type Bal = { customer_id: string; orders_count: number; purchases: number; paid: number; balance: number };

export function CustomersList({ canBalances, canEdit }: { canBalances: boolean; canEdit: boolean }) {
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [bal, setBal] = useState<Record<string, Bal>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, show] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: e } = await getBrowserSupabase()
      .from("customers")
      .select("id, full_name, phone, phone2, governorate_name, area_name, address, maps_url, notes, is_active, created_at")
      .order("created_at", { ascending: false })
      .limit(2000);
    if (e) {
      setError(friendlyError(e));
      setLoading(false);
      return;
    }
    setRows((data ?? []) as CustomerRow[]);
    if (canBalances) {
      const r = await rpc<Bal[]>("customer_balances");
      if (r.ok) setBal(Object.fromEntries((r.data ?? []).map((b) => [b.customer_id, b])));
      else setError(r.error);
    }
    setLoading(false);
  }, [canBalances]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
    return rows.filter((r) => (showArchived || r.is_active) && (!t || r.full_name.toLowerCase().includes(t) || r.phone.includes(t) || (r.phone2 ?? "").includes(t)));
  }, [rows, q, showArchived]);

  const totalOwed = useMemo(() => Object.values(bal).reduce((s, b) => s + (Number(b.balance) > 0 ? Number(b.balance) : 0), 0), [bal]);

  return (
    <div className="space-y-5">
      <NoticeBar notice={notice} />
      {canBalances && !loading && !error && <div className="grid gap-4 sm:grid-cols-2"><Stat label="عدد العملاء" value={rows.filter((r) => r.is_active).length} /><Stat label="إجمالي المستحق على العملاء" value={formatPrice(totalOwed)} tone={totalOwed > 0 ? "warn" : undefined} /></div>}
      <div className="flex flex-wrap items-center gap-3">
        <input className="field max-w-sm" placeholder="ابحث بالاسم أو الهاتف…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> إظهار المؤرشفين</label>
        {canEdit && !adding && <button type="button" className="btn btn-primary ms-auto" onClick={() => setAdding(true)}>+ إضافة عميل</button>}
      </div>
      {adding && (
        <CustomerForm
          onCancel={() => setAdding(false)}
          onError={(m) => show("err", m)}
          onSaved={(m) => {
            setAdding(false);
            show("ok", m);
            load();
          }}
        />
      )}
      <DataState loading={loading} error={error} empty={filtered.length === 0} emptyText="لا يوجد عملاء مطابقون." onRetry={load}>
        <TableWrap>
          <thead>
            <tr>
              <th className={th}>الاسم</th>
              <th className={th}>الهاتف</th>
              <th className={th}>المنطقة</th>
              {canBalances && <th className={th}>الطلبات</th>}
              {canBalances && <th className={th}>الرصيد (عليه)</th>}
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const b = bal[c.id];
              return (
                <tr key={c.id}>
                  <td className={td}>
                    <Link href={`/admin/customers/${c.id}`} className="font-medium text-olive-800 hover:underline">{c.full_name}</Link>
                    {!c.is_active && <span className="ms-2 rounded-full bg-beige-200 px-2 py-0.5 text-xs">مؤرشف</span>}
                  </td>
                  <td className={`${td} ltr`}>{c.phone}</td>
                  <td className={td}>{[c.governorate_name, c.area_name].filter(Boolean).join(" - ") || "—"}</td>
                  {canBalances && <td className={td}>{b ? b.orders_count : "—"}</td>}
                  {canBalances && (
                    <td className={`${td} ${b && Number(b.balance) > 0 ? "font-medium text-red-700" : ""}`}>
                      {b ? (Number(b.balance) < 0 ? `${formatPrice(-Number(b.balance))} (له)` : formatPrice(b.balance)) : "—"}
                    </td>
                  )}
                  <td className={td}><Link href={`/admin/customers/${c.id}`} className="btn btn-outline btn-sm">فتح</Link></td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </DataState>
    </div>
  );
}
