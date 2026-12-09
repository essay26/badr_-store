"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { formatPrice, formatQty, lineName } from "@/lib/format";
import { WhatsAppIcon } from "./icons";
import { useCart } from "./CartProvider";
import type { Governorate, PlacedOrder, Quote } from "@/lib/types";

export const LAST_ORDER_KEY = "badr_last_order_v1";
/** In-memory copy, used when sessionStorage is blocked (private modes, some in-app browsers). */
export const orderMemory: { current: PlacedOrder | null } = { current: null };

function normalizePhone(input: string): string {
  let p = input.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/[\s\-.()]/g, "");
  p = p.replace(/^(\+20|0020|20)/, "0");
  return p;
}

export function CheckoutForm({ zones, whatsappNumber }: { zones: Governorate[]; whatsappNumber: string }) {
  const router = useRouter();
  const { ready, lines, clear, refresh } = useCart();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [govId, setGovId] = useState("");
  const [areaId, setAreaId] = useState("");
  const [areaText, setAreaText] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState("");
  const [honeypot, setHoneypot] = useState("");

  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [couponError, setCouponError] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const gov = zones.find((g) => g.id === govId) ?? null;
  const areas = useMemo(() => (gov?.delivery_areas ?? []).filter((a) => a.is_active), [gov]);
  const live = useMemo(() => lines.filter((l) => l.available), [lines]);
  const itemsKey = live.map((l) => `${l.variantId}:${l.qty}`).join("|");

  useEffect(() => {
    if (ready) void refresh();
  }, [ready, refresh]);

  // Ask the database for the real price (prices, discount and delivery are never trusted from the browser).
  useEffect(() => {
    if (!ready || live.length === 0) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      const db = getBrowserSupabase();
      const { data, error: err } = await db.rpc("quote_order", {
        p_items: live.map((l) => ({ variant_id: l.variantId, quantity: l.qty })),
        p_governorate_id: govId || null,
        p_area_id: areaId || null,
        p_coupon: coupon || null,
      });
      if (cancelled) return;
      if (err) {
        if (coupon) {
          // A bad code: show why, drop the code and re-quote without it.
          setCouponError(friendlyError(err));
          setCoupon("");
        } else {
          setQuote(null);
          setQuoteError(friendlyError(err));
        }
      } else {
        setQuote(data as Quote);
        setQuoteError("");
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, itemsKey, govId, areaId, coupon]);

  function chooseGov(id: string) {
    setGovId(id);
    setAreaId("");
    setAreaText("");
  }

  function applyCoupon() {
    setCouponError("");
    setCoupon(couponInput.trim());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (honeypot) return;
    setError("");

    if (name.trim().length < 2) return setError("اكتب اسمك الكامل.");
    if (!/^01[0125][0-9]{8}$/.test(normalizePhone(phone))) return setError("رقم الهاتف غير صحيح. اكتب رقم موبايل مصري مثل 01012345678.");
    if (!govId) return setError("اختر المحافظة.");
    if (areas.length > 0 && !areaId) return setError("اختر المنطقة.");
    if (areas.length === 0 && areaText.trim().length < 2) return setError("اكتب اسم المنطقة أو الحي.");
    if (address.trim().length < 5) return setError("اكتب العنوان بالتفصيل (الشارع، رقم المبنى، الدور).");
    if (live.length === 0) return setError("السلة فارغة.");

    setSubmitting(true);
    const db = getBrowserSupabase();
    const { data, error: err } = await db.rpc("place_order", {
      p_items: live.map((l) => ({ variant_id: l.variantId, quantity: l.qty })),
      p_name: name.trim(),
      p_phone: phone,
      p_governorate_id: govId,
      p_area_id: areaId || null,
      p_area_text: areas.length === 0 ? areaText.trim() : null,
      p_address: address.trim(),
      p_notes: notes.trim() || null,
      p_coupon: coupon || null,
    });
    if (err || !data) {
      setSubmitting(false);
      setError(friendlyError(err));
      return;
    }
    const placed: PlacedOrder = { ...(data as PlacedOrder), whatsapp_number: whatsappNumber };
    orderMemory.current = placed;
    try {
      sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(placed));
      sessionStorage.removeItem(LAST_ORDER_KEY + "_opened");
    } catch {
      /* ignore */
    }
    clear();
    router.push("/order-success");
  }

  if (!ready) return <div className="py-24 text-center text-olive-800/60">جارٍ التحميل…</div>;

  if (lines.length === 0) {
    return (
      <div className="rounded-[28px] border border-dashed border-beige-300 py-24 text-center">
        <p className="text-2xl text-olive-900">السلة فارغة</p>
        <Link href="/products" className="btn btn-primary mt-8">
          تصفح المنتجات
        </Link>
      </div>
    );
  }

  const feeText = !gov ? "اختر المحافظة" : quote?.delivery_fee_pending ? "تُحدد عند التأكيد" : quote?.delivery_fee != null ? formatPrice(quote.delivery_fee) : "…";

  return (
    <form onSubmit={submit} noValidate className="grid gap-10 lg:grid-cols-[1fr_400px] lg:items-start">
      <div className="space-y-8">
        <fieldset className="space-y-5 rounded-[24px] border border-beige-200 bg-cream-50 p-6 sm:p-8">
          <legend className="px-2 font-display text-2xl text-olive-900">بيانات التوصيل</legend>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="field-label">الاسم الكامل</label>
              <input id="name" className="field" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
            </div>
            <div>
              <label htmlFor="phone" className="field-label">رقم الموبايل</label>
              <input id="phone" className="field ltr text-end" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} required />
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="gov" className="field-label">المحافظة</label>
              <select id="gov" className="field" value={govId} onChange={(e) => chooseGov(e.target.value)} required>
                <option value="">اختر المحافظة</option>
                {zones.map((g) => (
                  <option key={g.id} value={g.id}>{g.name_ar}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="area" className="field-label">المنطقة</label>
              {areas.length > 0 ? (
                <select id="area" className="field" value={areaId} onChange={(e) => setAreaId(e.target.value)} required>
                  <option value="">اختر المنطقة</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>{a.name_ar}</option>
                  ))}
                </select>
              ) : (
                <input id="area" className="field" placeholder={gov ? "اكتب اسم المنطقة أو الحي" : "اختر المحافظة أولًا"} disabled={!gov} value={areaText} onChange={(e) => setAreaText(e.target.value)} maxLength={100} required />
              )}
            </div>
          </div>

          <div>
            <label htmlFor="address" className="field-label">العنوان بالتفصيل</label>
            <textarea id="address" className="field min-h-24" placeholder="اسم الشارع، رقم المبنى، الدور، أقرب علامة مميزة" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} required />
          </div>

          <div>
            <label htmlFor="notes" className="field-label">ملاحظات (اختياري)</label>
            <textarea id="notes" className="field min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
          </div>

          {/* Honeypot: real people never see or fill this */}
          <div className="absolute -start-[9999px]" aria-hidden="true">
            <label>
              الموقع الإلكتروني
              <input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
            </label>
          </div>
        </fieldset>
      </div>

      <aside className="rounded-[24px] bg-olive-900 p-7 text-cream lg:sticky lg:top-28">
        <h2 className="mb-5 text-2xl text-cream">ملخص الطلب</h2>
        <ul className="space-y-3 border-b border-cream/15 pb-5 text-[15px]">
          {(quote?.lines ?? live.map((l) => ({ variant_id: l.variantId, product_name: l.name, variant_label: l.label, unit_ar: l.unit, quantity: l.qty, unit_price: l.price, line_total: l.price * l.qty }))).map((l) => (
            <li key={l.variant_id} className="flex justify-between gap-4">
              <span className="text-cream/85">
                {lineName(l.product_name, l.variant_label)}
                <span className="text-cream/55"> × {formatQty(l.quantity, l.unit_ar)}</span>
              </span>
              <span className="shrink-0 font-medium">{formatPrice(l.line_total)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5">
          <label htmlFor="coupon" className="mb-1.5 block text-sm text-cream/75">كود الخصم</label>
          <div className="flex gap-2">
            <input id="coupon" className="w-full rounded-xl border border-cream/20 bg-olive-950/60 px-4 py-2.5 text-cream outline-none placeholder:text-cream/35 focus:border-gold ltr" value={couponInput} onChange={(e) => setCouponInput(e.target.value)} placeholder="CODE" />
            <button type="button" onClick={applyCoupon} className="rounded-xl border border-gold/60 px-5 text-sm text-gold-300 transition hover:bg-gold hover:text-olive-950">
              تطبيق
            </button>
          </div>
          {(couponError || quoteError) && <p className="mt-2 text-sm text-red-200">{couponError || quoteError}</p>}
          {coupon && !couponError && !quoteError && quote?.coupon_code && <p className="mt-2 text-sm text-gold-300">تم تطبيق الكود {quote.coupon_code}.</p>}
        </div>

        <dl className="mt-5 space-y-3 text-[15px]">
          <div className="flex justify-between">
            <dt className="text-cream/75">المجموع الفرعي</dt>
            <dd>{quote ? formatPrice(quote.subtotal) : "…"}</dd>
          </div>
          {quote && quote.discount > 0 && (
            <div className="flex justify-between text-gold-300">
              <dt>الخصم{quote.discount_label ? ` (${quote.discount_label})` : ""}</dt>
              <dd>-{formatPrice(quote.discount)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-cream/75">رسوم التوصيل</dt>
            <dd className={quote?.delivery_fee_pending ? "text-gold-300" : ""}>{feeText}</dd>
          </div>
        </dl>
        <div className="my-5 h-px bg-cream/15" />
        <div className="flex items-baseline justify-between">
          <span className="text-lg">الإجمالي</span>
          <span className="text-2xl font-bold text-gold-300">{quote ? formatPrice(quote.total) : "…"}</span>
        </div>
        {quote?.delivery_fee_pending && <p className="mt-2 text-xs text-cream/60">الإجمالي بدون رسوم التوصيل. سنؤكد الرسوم معك على واتساب قبل الشحن.</p>}

        {error && (
          <p role="alert" className="mt-5 rounded-xl bg-red-950/50 p-3 text-sm leading-7 text-red-100">
            {error}
          </p>
        )}

        <button type="submit" disabled={submitting || !quote} className="btn btn-gold mt-6 w-full gap-3 py-4 text-base">
          <WhatsAppIcon className="h-5 w-5" />
          {submitting ? "جارٍ إرسال الطلب…" : "إرسال الطلب عبر واتساب"}
        </button>
        <p className="mt-3 text-center text-xs text-cream/55">سنحفظ طلبك ثم نفتح واتساب برسالة جاهزة لتأكيده.</p>
      </aside>
    </form>
  );
}
