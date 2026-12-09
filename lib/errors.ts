const MESSAGES: Record<string, string> = {
  "badr:items_invalid": "السلة غير صالحة. حدّث الصفحة وحاول مرة أخرى.",
  "badr:item_unavailable": "أحد المنتجات في السلة لم يعد متاحًا. احذفه ثم أعد المحاولة.",
  "badr:quantity_invalid": "الكمية غير صحيحة لأحد المنتجات. راجع السلة.",
  "badr:name_invalid": "اكتب اسمك (من حرفين إلى 100 حرف).",
  "badr:phone_invalid": "رقم الهاتف غير صحيح. اكتب رقم موبايل مصري مثل 01012345678.",
  "badr:address_invalid": "اكتب العنوان بالتفصيل (على الأقل 5 أحرف).",
  "badr:notes_invalid": "الملاحظات طويلة جدًا (الحد الأقصى 500 حرف).",
  "badr:zone_invalid": "اختر المحافظة والمنطقة من القائمة.",
  "badr:area_required": "اختر المنطقة أو اكتب اسمها.",
  "badr:coupon_invalid": "كود الخصم غير صحيح أو غير متاح لهذا الطلب.",
  "badr:rate_limited": "تم إرسال طلبات كثيرة. حاول مرة أخرى بعد قليل.",
  "badr:forbidden": "ليس لديك صلاحية لتنفيذ هذا الإجراء.",
};

/** Turns a database error into a message a customer or admin can act on. */
export function friendlyError(err: { message?: string } | null | undefined, fallback = "حدث خطأ غير متوقع. حاول مرة أخرى."): string {
  const msg = err?.message ?? "";
  for (const key of Object.keys(MESSAGES)) {
    if (msg.includes(key)) return MESSAGES[key];
  }
  if (/row-level security|permission denied|JWT/i.test(msg)) return "ليس لديك صلاحية لتنفيذ هذا الإجراء. سجّل الدخول كمسؤول.";
  if (/duplicate key|unique/i.test(msg)) return "هذه القيمة مستخدمة بالفعل. اختر قيمة مختلفة.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "تعذّر الاتصال بالإنترنت. تأكد من الاتصال وأعد المحاولة.";
  return fallback;
}
