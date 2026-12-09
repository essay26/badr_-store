"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { slugify } from "@/lib/format";
import { ImageUpload } from "./ImageUpload";
import { Card, ConfirmButton, Field, NoticeBar, Toggle, nnum, nz, useNotice } from "./ui";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Draft = Record<string, any>;

export type FieldDef = {
  key: string;
  label: string;
  type: "text" | "ltr" | "textarea" | "number" | "select" | "toggle" | "image" | "datetime" | "items";
  options?: { value: string; label: string }[];
  numeric?: boolean; // select whose value is stored as a number
  hint?: string;
  required?: boolean;
  full?: boolean;
  lockOnEdit?: boolean;
  showIf?: (d: Draft) => boolean;
};

export type CrudProps = {
  table: string;
  singular: string;
  fields: FieldDef[];
  defaults: Draft;
  initial: Draft[];
  summary: (row: Draft) => { title: string; subtitle?: string; image?: string | null };
  hasSort?: boolean;
  activeKey?: string | null;
  slugFrom?: string;
  imageFolder?: string;
  emptyText?: string;
  protectDelete?: (row: Draft) => boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toDraft(fields: FieldDef[], row: Draft): Draft {
  const d: Draft = {};
  for (const f of fields) {
    const v = row[f.key];
    if (f.type === "toggle") d[f.key] = Boolean(v);
    else if (f.type === "datetime") d[f.key] = toLocalInput(v ?? null);
    else if (f.type === "items") d[f.key] = Array.isArray(v) ? v.map((x: Draft) => ({ title: x.title ?? "", text: x.text ?? "" })) : [];
    else if (f.type === "image") d[f.key] = v ?? null;
    else d[f.key] = v === null || v === undefined ? "" : String(v);
  }
  return d;
}

export function CrudManager(props: CrudProps) {
  const { table, singular, fields, defaults, initial, summary, hasSort = true, activeKey = "is_active", slugFrom, imageFolder = "misc", emptyText, protectDelete } = props;
  const router = useRouter();
  const [rows, setRows] = useState<Draft[]>(initial);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [notice, show] = useNotice();

  useEffect(() => setRows(initial), [initial]);

  const set = (key: string, value: unknown) => setDraft((d) => ({ ...d, [key]: value }));

  function startNew() {
    setDraft(toDraft(fields, defaults));
    setEditing("new");
  }
  function startEdit(row: Draft) {
    setDraft(toDraft(fields, row));
    setEditing(row.id);
  }

  function buildPayload(): Draft | string {
    const out: Draft = {};
    for (const f of fields) {
      if (f.showIf && !f.showIf(draft)) {
        if (f.type === "items") out[f.key] = [];
        continue;
      }
      const v = draft[f.key];
      switch (f.type) {
        case "text":
        case "ltr":
        case "textarea": {
          const t = nz(String(v ?? ""));
          if (f.required && !t) return `الحقل «${f.label}» مطلوب.`;
          out[f.key] = t;
          break;
        }
        case "number": {
          const n = nnum(String(v ?? ""));
          if (f.required && n === null) return `الحقل «${f.label}» مطلوب ويجب أن يكون رقمًا.`;
          if (String(v ?? "").trim() !== "" && n === null) return `الحقل «${f.label}» يجب أن يكون رقمًا.`;
          out[f.key] = n;
          break;
        }
        case "select": {
          const s = String(v ?? "");
          if (f.required && !s) return `اختر «${f.label}».`;
          out[f.key] = s === "" ? null : f.numeric ? Number(s) : s;
          break;
        }
        case "toggle":
          out[f.key] = Boolean(v);
          break;
        case "image":
          out[f.key] = v ?? null;
          break;
        case "datetime":
          out[f.key] = fromLocalInput(String(v ?? ""));
          break;
        case "items":
          out[f.key] = (Array.isArray(v) ? v : []).filter((x: Draft) => String(x.title).trim() || String(x.text).trim()).map((x: Draft) => ({ title: String(x.title).trim(), text: String(x.text).trim() }));
          break;
      }
    }
    if (slugFrom && "slug" in defaults && !out.slug) out.slug = slugify(String(out[slugFrom] ?? ""));
    return out;
  }

  async function save() {
    const payload = buildPayload();
    if (typeof payload === "string") return show("err", payload);
    setBusy(true);
    const db = getBrowserSupabase();
    if (editing === "new") {
      if (hasSort) payload.sort_order = rows.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0) + 1;
      const { error } = await db.from(table).insert(payload);
      setBusy(false);
      if (error) return show("err", friendlyError(error));
    } else {
      const { error } = await db.from(table).update(payload).eq("id", editing);
      setBusy(false);
      if (error) return show("err", friendlyError(error));
    }
    show("ok", "تم الحفظ");
    setEditing(null);
    router.refresh();
  }

  async function remove(id: string) {
    setBusy(true);
    const { error } = await getBrowserSupabase().from(table).delete().eq("id", id);
    setBusy(false);
    if (error) return show("err", friendlyError(error));
    show("ok", "تم الحذف");
    setEditing(null);
    router.refresh();
  }

  async function toggleActive(row: Draft, value: boolean) {
    if (!activeKey) return;
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, [activeKey]: value } : r)));
    const { error } = await getBrowserSupabase().from(table).update({ [activeKey]: value }).eq("id", row.id);
    if (error) {
      show("err", friendlyError(error));
      setRows(initial);
    } else router.refresh();
  }

  async function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[index], next[j]] = [next[j], next[index]];
    setRows(next.map((r, i) => ({ ...r, sort_order: i + 1 })));
    const db = getBrowserSupabase();
    const changed = next.map((r, i) => ({ id: r.id, order: i + 1, was: Number(r.sort_order) })).filter((x) => x.order !== x.was);
    const results = await Promise.all(changed.map((x) => db.from(table).update({ sort_order: x.order }).eq("id", x.id)));
    const failed = results.find((r) => r.error);
    if (failed?.error) show("err", friendlyError(failed.error));
    router.refresh();
  }

  function renderField(f: FieldDef) {
    if (f.showIf && !f.showIf(draft)) return null;
    const wrap = f.full || f.type === "textarea" || f.type === "items" || f.type === "image" ? "sm:col-span-2" : "";
    const lock = f.lockOnEdit && editing !== "new";
    switch (f.type) {
      case "text":
        return <Field key={f.key} label={f.label} hint={f.hint} className={wrap}><input className="field" value={draft[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} /></Field>;
      case "ltr":
        return <Field key={f.key} label={f.label} hint={f.hint} className={wrap}><input className="field ltr text-end" value={draft[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} /></Field>;
      case "textarea":
        return <Field key={f.key} label={f.label} hint={f.hint} className={wrap}><textarea className="field min-h-28" value={draft[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} /></Field>;
      case "number":
        return <Field key={f.key} label={f.label} hint={f.hint} className={wrap}><input className="field ltr text-end" inputMode="decimal" value={draft[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} /></Field>;
      case "select":
        return (
          <Field key={f.key} label={f.label} hint={f.hint} className={wrap}>
            <select className="field" disabled={lock} value={draft[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)}>
              {!f.required && <option value="">—</option>}
              {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
        );
      case "datetime":
        return <Field key={f.key} label={f.label} hint={f.hint} className={wrap}><input type="datetime-local" className="field ltr" value={draft[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} /></Field>;
      case "toggle":
        return <div key={f.key} className={`flex items-end ${wrap}`}><Toggle checked={Boolean(draft[f.key])} onChange={(v) => set(f.key, v)} label={f.label} /></div>;
      case "image":
        return <div key={f.key} className={wrap}><ImageUpload value={draft[f.key] ?? null} onChange={(u) => set(f.key, u)} folder={imageFolder} label={f.label} /></div>;
      case "items": {
        const items: { title: string; text: string }[] = draft[f.key] ?? [];
        return (
          <div key={f.key} className={wrap}>
            <span className="field-label">{f.label}</span>
            <div className="space-y-3">
              {items.map((it, i) => (
                <div key={i} className="grid gap-3 rounded-xl border border-beige-300 bg-cream-100 p-3 sm:grid-cols-[1fr_2fr_auto]">
                  <input className="field" placeholder="العنوان" value={it.title} onChange={(e) => set(f.key, items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                  <input className="field" placeholder="النص" value={it.text} onChange={(e) => set(f.key, items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                  <button type="button" className="text-sm text-red-700 hover:underline" onClick={() => set(f.key, items.filter((_, j) => j !== i))}>حذف</button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-outline btn-sm mt-3" onClick={() => set(f.key, [...items, { title: "", text: "" }])}>إضافة نقطة</button>
          </div>
        );
      }
    }
  }

  const form = (
    <Card title={editing === "new" ? `إضافة ${singular}` : `تعديل ${singular}`}>
      <div className="grid gap-5 sm:grid-cols-2">{fields.map(renderField)}</div>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setEditing(null)}>إلغاء</button>
      </div>
    </Card>
  );

  return (
    <div className="space-y-5">
      <NoticeBar notice={notice} />
      {editing === null && (
        <div>
          <button type="button" className="btn btn-primary" onClick={startNew}>إضافة {singular}</button>
        </div>
      )}
      {editing === "new" && form}

      {rows.length === 0 && editing !== "new" && (
        <p className="rounded-2xl border border-dashed border-beige-300 py-14 text-center text-olive-800/70">{emptyText ?? "لا توجد عناصر بعد."}</p>
      )}

      <ul className="space-y-3">
        {rows.map((row, i) => {
          if (editing === row.id) return <li key={row.id}>{form}</li>;
          const s = summary(row);
          const active = activeKey ? Boolean(row[activeKey]) : true;
          return (
            <li key={row.id} className={`flex flex-wrap items-center gap-4 rounded-2xl border border-beige-200 bg-cream-50 p-4 ${active ? "" : "opacity-60"}`}>
              {s.image !== undefined && (
                <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-beige-100">
                  {s.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.image} alt="" className="h-full w-full object-cover" />
                  )}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-olive-900">{s.title}</p>
                {s.subtitle && <p className="truncate text-sm text-olive-800/65">{s.subtitle}</p>}
              </div>
              {activeKey && <Toggle checked={active} onChange={(v) => toggleActive(row, v)} label="مفعّل" />}
              <div className="flex items-center gap-2">
                {hasSort && (
                  <>
                    <button type="button" className="rounded-full border border-beige-300 px-2.5 py-1 text-olive-800 hover:border-olive-600 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="للأعلى">▲</button>
                    <button type="button" className="rounded-full border border-beige-300 px-2.5 py-1 text-olive-800 hover:border-olive-600 disabled:opacity-30" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="للأسفل">▼</button>
                  </>
                )}
                <button type="button" className="btn btn-outline btn-sm" onClick={() => startEdit(row)}>تعديل</button>
                {!(protectDelete && protectDelete(row)) && (
                  <ConfirmButton onConfirm={() => remove(row.id)} disabled={busy}>حذف</ConfirmButton>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
