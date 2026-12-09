import { formatPrice, formatQty, lineName, toWhatsAppNumber } from "./format";
import type { PlacedOrder } from "./types";

/** Builds the complete Arabic order message sent through WhatsApp click-to-chat. */
export function buildOrderMessage(o: PlacedOrder, brand = "بدر | BADR"): string {
  const L: string[] = [];
  L.push(`*طلب جديد من ${brand}*`);
  L.push(`رقم الطلب: ${o.order_code}`);
  L.push("");
  L.push("*بيانات العميل*");
  L.push(`الاسم: ${o.customer_name}`);
  L.push(`رقم الهاتف: ${o.phone}`);
  if (o.governorate_name) L.push(`المحافظة: ${o.governorate_name}`);
  if (o.area_name) L.push(`المنطقة: ${o.area_name}`);
  L.push(`العنوان: ${o.address}`);
  L.push("");
  L.push("*المنتجات*");
  o.lines.forEach((l, i) => {
    L.push(`${i + 1}. ${lineName(l.product_name, l.variant_label)}`);
    L.push(
      `   الكمية: ${formatQty(l.quantity, l.unit_ar)} × ${formatPrice(l.unit_price)} = ${formatPrice(l.line_total)}`,
    );
  });
  L.push("");
  L.push(`المجموع الفرعي: ${formatPrice(o.subtotal)}`);
  if (o.discount > 0) {
    L.push(`الخصم${o.discount_label ? ` (${o.discount_label})` : ""}: -${formatPrice(o.discount)}`);
  }
  L.push(
    o.delivery_fee === null
      ? "رسوم التوصيل: سيتم تحديدها عند تأكيد الطلب"
      : `رسوم التوصيل: ${formatPrice(o.delivery_fee)}`,
  );
  L.push(`*الإجمالي: ${formatPrice(o.total)}*${o.delivery_fee === null ? " (بدون رسوم التوصيل)" : ""}`);
  if (o.notes) {
    L.push("");
    L.push(`ملاحظات: ${o.notes}`);
  }
  return L.join("\n");
}

/** WhatsApp click-to-chat link. */
export function whatsappLink(number: string, text?: string): string {
  const n = toWhatsAppNumber(number);
  return text ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : `https://wa.me/${n}`;
}
