"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { rpc } from "@/lib/admin/rpc";
import { ROLE_LABELS } from "@/lib/admin/labels";
import { friendlyError } from "@/lib/errors";
import { Card, ConfirmButton, Field, NoticeBar, Toggle, useNotice } from "@/components/admin/ui";
import { DataState } from "@/components/admin/DataState";
import { createStaffLogin } from "@/app/admin/(panel)/staff/actions";

type AdminRow = { user_id: string; role: "owner" | "manager" | "employee"; full_name: string | null; is_active: boolean; created_at: string | null };
type Catalog = { key: string; group_ar: string; label_ar: string; sort_order: number };
type Draft = {
  isNew: boolean;
  userId: string;
  name: string;
  role: "manager" | "employee";
  active: boolean;
  perms: string[];
  createMode: "auto" | "manual";
  email: string;
  password: string;
};

const PRESETS: { label: string; role: "manager" | "employee"; perms: string[] | "all" }[] = [
  { label: "مدير (كل الصلاحيات)", role: "manager", perms: "all" },
  {
    label: "موظف مبيعات",
    role: "employee",
    perms: ["dashboard.view", "products.view", "inventory.view", "customers.view", "customers.edit", "sales.view", "sales.create", "sales.edit", "payments.record"],
  },
  { label: "أمين مخزن", role: "employee", perms: ["products.view", "inventory.view", "inventory.adjust", "suppliers.view", "purchases.create"] },
  {
    label: "محاسب",
    role: "employee",
    perms: ["dashboard.view", "finance.view", "customers.view", "customers.balances", "suppliers.view", "suppliers.balances", "expenses.view", "expenses.create", "expenses.manage", "reports.view", "reports.financial", "inventory.view", "inventory.cost", "sales.view"],
  },
  { label: "بدون صلاحيات", role: "employee", perms: [] },
];

const emptyDraft = (): Draft => ({ isNew: true, userId: "", name: "", role: "employee", active: true, perms: [], createMode: "auto", email: "", password: "" });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function StaffManager({ myUserId }: { myUserId: string }) {
  const [staff, setStaff] = useState<AdminRow[]>([]);
  const [perms, setPerms] = useState<Record<string, string[]>>({});
  const [catalog, setCatalog] = useState<Catalog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, show] = useNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const db = getBrowserSupabase();
    const [a, p, c] = await Promise.all([
      db.from("admins").select("user_id, role, full_name, is_active, created_at").order("created_at"),
      db.from("staff_permissions").select("user_id, permission"),
      db.from("permission_catalog").select("key, group_ar, label_ar, sort_order").order("sort_order"),
    ]);
    const err = a.error ?? p.error ?? c.error;
    if (err) {
      setError(friendlyError(err, "تعذّر تحميل الموظفين."));
      setLoading(false);
      return;
    }
    const map: Record<string, string[]> = {};
    for (const r of (p.data ?? []) as { user_id: string; permission: string }[]) (map[r.user_id] ??= []).push(r.permission);
    setStaff((a.data ?? []) as AdminRow[]);
    setPerms(map);
    setCatalog((c.data ?? []) as Catalog[]);
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => {
    const g: { name: string; items: Catalog[] }[] = [];
    for (const item of catalog) {
      let grp = g.find((x) => x.name === item.group_ar);
      if (!grp) g.push((grp = { name: item.group_ar, items: [] }));
      grp.items.push(item);
    }
    return g;
  }, [catalog]);

  const edit = (s: AdminRow) =>
    setDraft({ ...emptyDraft(), isNew: false, userId: s.user_id, name: s.full_name ?? "", role: s.role === "manager" ? "manager" : "employee", active: s.is_active, perms: perms[s.user_id] ?? [] });

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    if (!draft) return;
    const all = catalog.map((c) => c.key);
    const list = p.perms === "all" ? all : p.perms.filter((k) => all.includes(k));
    setDraft({ ...draft, role: p.role, perms: list });
  };

  const togglePerm = (key: string, on: boolean) => {
    if (!draft) return;
    setDraft({ ...draft, perms: on ? Array.from(new Set([...draft.perms, key])) : draft.perms.filter((k) => k !== key) });
  };

  const save = async () => {
    if (!draft || busy) return;
    if (draft.name.trim().length < 2) return show("err", "اكتب اسم الموظف (حرفان على الأقل).");
    setBusy(true);
    try {
      if (draft.isNew && draft.createMode === "auto") {
        const r = await createStaffLogin({ email: draft.email, password: draft.password, fullName: draft.name.trim(), role: draft.role, isActive: draft.active, permissions: draft.perms });
        if (!r.ok) {
          show("err", r.error);
          if (r.code === "no_service_key") setDraft({ ...draft, createMode: "manual" });
          return;
        }
        show("ok", "تم إنشاء الحساب وإضافة الموظف.");
      } else {
        const id = draft.isNew ? draft.userId.trim() : draft.userId;
        if (!UUID.test(id)) return show("err", "معرّف المستخدم غير صحيح. انسخه من Supabase > Authentication > Users.");
        const r = await rpc("staff_save", { p_user_id: id, p_full_name: draft.name.trim(), p_role: draft.role, p_is_active: draft.active, p_permissions: draft.perms });
        if (!r.ok) return show("err", r.error);
        show("ok", "تم الحفظ.");
      }
      setDraft(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: AdminRow) => {
    setBusy(true);
    const r = await rpc("staff_remove", { p_user_id: s.user_id });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    show("ok", "تم حذف الموظف من الفريق. (حساب الدخول نفسه يبقى في Supabase دون صلاحيات.)");
    if (draft?.userId === s.user_id) setDraft(null);
    await load();
  };

  const deactivate = async (s: AdminRow) => {
    setBusy(true);
    const r = await rpc("staff_save", { p_user_id: s.user_id, p_full_name: s.full_name ?? "موظف", p_role: s.role === "manager" ? "manager" : "employee", p_is_active: !s.is_active, p_permissions: perms[s.user_id] ?? [] });
    setBusy(false);
    if (!r.ok) return show("err", r.error);
    show("ok", s.is_active ? "تم إيقاف الحساب." : "تم تفعيل الحساب.");
    await load();
  };

  return (
    <div className="space-y-6">
      <NoticeBar notice={notice} />
      {!draft && (
        <div>
          <button type="button" className="btn btn-primary" onClick={() => setDraft(emptyDraft())}>
            + إضافة موظف
          </button>
        </div>
      )}

      {draft && (
        <Card title={draft.isNew ? "موظف جديد" : "تعديل الموظف"}>
          <div className="space-y-5">
            {draft.isNew && (
              <div className="rounded-xl border border-beige-200 bg-beige-100/50 p-4">
                <div className="mb-3 flex flex-wrap gap-2">
                  <button type="button" className={`btn btn-sm ${draft.createMode === "auto" ? "btn-primary" : "btn-outline"}`} onClick={() => setDraft({ ...draft, createMode: "auto" })}>
                    إنشاء حساب دخول جديد
                  </button>
                  <button type="button" className={`btn btn-sm ${draft.createMode === "manual" ? "btn-primary" : "btn-outline"}`} onClick={() => setDraft({ ...draft, createMode: "manual" })}>
                    لصق معرّف مستخدم موجود
                  </button>
                </div>
                {draft.createMode === "auto" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="البريد الإلكتروني">
                      <input className="field ltr" type="email" autoComplete="off" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
                    </Field>
                    <Field label="كلمة المرور" hint="8 أحرف على الأقل. سلّمها للموظف ليغيّرها لاحقًا.">
                      <input className="field ltr" type="text" autoComplete="new-password" value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} />
                    </Field>
                  </div>
                ) : (
                  <Field label="معرّف المستخدم (User ID)" hint="أنشئ المستخدم من Supabase > Authentication > Users ثم انسخ الـ UID والصقه هنا.">
                    <input className="field ltr" value={draft.userId} onChange={(e) => setDraft({ ...draft, userId: e.target.value })} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
                  </Field>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="الاسم">
                <input className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <Field label="الدور">
                <select className="field" value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as Draft["role"] })}>
                  <option value="manager">{ROLE_LABELS.manager}</option>
                  <option value="employee">{ROLE_LABELS.employee}</option>
                </select>
              </Field>
            </div>
            <Toggle checked={draft.active} onChange={(v) => setDraft({ ...draft, active: v })} label={draft.active ? "الحساب مفعّل" : "الحساب موقوف"} />

            <div>
              <p className="field-label">تعبئة سريعة حسب الوظيفة</p>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <button key={p.label} type="button" className="btn btn-outline btn-sm" onClick={() => applyPreset(p)}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {groups.map((g) => (
                <fieldset key={g.name} className="rounded-xl border border-beige-200 p-4">
                  <legend className="px-2 font-display text-olive-900">{g.name}</legend>
                  <div className="space-y-2">
                    {g.items.map((it) => (
                      <label key={it.key} className="flex items-start gap-2 text-sm">
                        <input type="checkbox" className="mt-1" checked={draft.perms.includes(it.key)} onChange={(e) => togglePerm(it.key, e.target.checked)} />
                        <span>{it.label_ar}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
                {busy ? "جارٍ الحفظ…" : "حفظ"}
              </button>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setDraft(null)}>
                إلغاء
              </button>
            </div>
          </div>
        </Card>
      )}

      <DataState loading={loading} error={error} onRetry={load} empty={staff.length === 0} emptyText="لا يوجد موظفون.">
        <div className="space-y-3">
          {staff.map((s) => {
            const isOwner = s.role === "owner";
            const mine = s.user_id === myUserId;
            const count = perms[s.user_id]?.length ?? 0;
            return (
              <div key={s.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-beige-200 bg-cream-50 p-4">
                <div className="min-w-0">
                  <p className="font-medium text-olive-900">
                    {s.full_name || "بدون اسم"} {mine && <span className="text-xs text-olive-800/60">(أنت)</span>}
                  </p>
                  <p className="mt-1 text-sm text-olive-800/70">
                    <span className="me-2 rounded-full bg-olive-100 px-2 py-0.5 text-xs text-olive-800">{ROLE_LABELS[s.role] ?? s.role}</span>
                    <span className={`me-2 rounded-full px-2 py-0.5 text-xs ${s.is_active ? "bg-olive-100 text-olive-800" : "bg-red-100 text-red-800"}`}>{s.is_active ? "مفعّل" : "موقوف"}</span>
                    {isOwner ? "كل الصلاحيات" : `${count} صلاحية`}
                  </p>
                  <p className="ltr mt-1 text-xs text-olive-800/50">{s.user_id}</p>
                </div>
                {!isOwner && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => edit(s)}>
                      تعديل
                    </button>
                    <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} message={s.is_active ? "إيقاف هذا الحساب؟ لن يستطيع الدخول للوحة التحكم." : "تفعيل هذا الحساب مرة أخرى؟"} onConfirm={() => deactivate(s)}>
                      {s.is_active ? "إيقاف" : "تفعيل"}
                    </ConfirmButton>
                    <ConfirmButton disabled={busy} message="حذف هذا الموظف من الفريق نهائيًا؟ سجل نشاطه يبقى محفوظًا." onConfirm={() => remove(s)}>
                      حذف
                    </ConfirmButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </DataState>
    </div>
  );
}
