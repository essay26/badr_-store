const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export const CURRENCY = "ج.م";

export function formatNumber(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return nf.format(Number.isFinite(v) ? v : 0);
}

export function formatPrice(n: number | string | null | undefined): string {
  return `${formatNumber(n)} ${CURRENCY}`;
}

/** "5 كجم" for weight lines, plain number for package counts. */
export function formatQty(qty: number, unit?: string | null): string {
  return unit ? `${formatNumber(qty)} ${unit}` : formatNumber(qty);
}

/** Name shown for a purchasable line: "زيت زيتون - 1 لتر". */
export function lineName(productName: string, variantLabel?: string | null): string {
  return variantLabel ? `${productName} - ${variantLabel}` : productName;
}

/** Digits only, converted to the international Egyptian format used by wa.me links. */
export function toWhatsAppNumber(input: string | null | undefined): string {
  let d = (input ?? "")
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "20" + d.slice(1);
  return d;
}

/** 201036369264 -> 01036369264 (how Egyptians read it). */
export function toLocalPhone(input: string | null | undefined): string {
  const d = toWhatsAppNumber(input);
  return d.startsWith("20") ? "0" + d.slice(2) : d;
}

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Cairo",
      numberingSystem: "latn",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** URL-safe slug that keeps Arabic letters. */
export function slugify(input: string): string {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return s || `item-${Math.random().toString(36).slice(2, 8)}`;
}

export function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Only allow same-site paths or http(s) links in admin-entered button URLs. */
export function safeHref(url: string | null | undefined): string {
  const u = (url ?? "").trim();
  if (!u) return "#";
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  if (/^https?:\/\//i.test(u)) return u;
  return "#";
}
