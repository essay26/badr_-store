"use client";

import { useRef, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { compressImage } from "@/lib/image";
import { friendlyError } from "@/lib/errors";

/** Uploads an image to the public "media" bucket and reports its URL. */
export function ImageUpload({
  value,
  onChange,
  folder = "misc",
  label = "الصورة",
  round = false,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  folder?: string;
  label?: string;
  round?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) return setError("اختر ملف صورة (JPG أو PNG أو WebP).");
    setBusy(true);
    try {
      const prepared = await compressImage(file);
      if (prepared.size > 5 * 1024 * 1024) throw new Error("حجم الصورة أكبر من 5 ميجابايت.");
      const ext = (prepared.name.split(".").pop() || "webp").toLowerCase().replace(/[^a-z0-9]/g, "") || "webp";
      const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const db = getBrowserSupabase();
      const { error: err } = await db.storage.from("media").upload(path, prepared, { cacheControl: "31536000", contentType: prepared.type, upsert: false });
      if (err) throw err;
      const { data } = db.storage.from("media").getPublicUrl(path);
      onChange(data.publicUrl);
    } catch (e) {
      setError(e instanceof Error && e.message.includes("5 ميجا") ? e.message : friendlyError(e as { message?: string }, "تعذّر رفع الصورة. حاول مرة أخرى."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <span className="field-label">{label}</span>
      <div className="flex items-center gap-4">
        <div className={`flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden border border-dashed border-beige-300 bg-beige-100 text-xs text-olive-800/50 ${round ? "rounded-full" : "rounded-xl"}`}>
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="h-full w-full object-cover" />
          ) : (
            "لا توجد صورة"
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "جارٍ الرفع…" : value ? "تغيير الصورة" : "رفع صورة"}
          </button>
          {value && !busy && (
            <button type="button" className="text-sm text-red-700 hover:underline" onClick={() => onChange(null)}>
              إزالة الصورة
            </button>
          )}
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
