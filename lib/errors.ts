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
  "badr:out_of_stock": "الكمية المطلوبة غير متوفرة حاليًا لأحد المنتجات. قلّل الكمية أو تواصل معنا.",
  "badr:insufficient_stock": "الكمية المتاحة في المخزون لا تكفي لإتمام العملية.",
  "badr:stock_direct": "لا يمكن تعديل المخزون مباشرة. استخدم حركة مخزون أو جردًا.",
  "badr:stock_history_immutable": "سجل حركة المخزون لا يمكن تعديله أو حذفه.",
  "badr:reason_required": "اكتب سببًا واضحًا للعملية.",
  "badr:variant_unknown": "الصنف غير موجود.",
  "badr:type_invalid": "نوع العملية غير صحيح.",
  "badr:cost_invalid": "سعر الشراء غير صحيح.",
  "badr:stocktake_open": "يوجد جرد مفتوح بالفعل. أنهِه أو ألغِه أولًا.",
  "badr:stocktake_closed": "هذا الجرد مغلق ولا يمكن تعديله.",
  "badr:stocktake_empty": "لا توجد منتجات متابَعة مخزونها لبدء الجرد. سجّل رصيدًا افتتاحيًا أولًا.",
  "badr:customer_unknown": "العميل غير موجود أو تمت أرشفته.",
  "badr:url_invalid": "رابط الموقع يجب أن يبدأ بـ http أو https.",
  "badr:supplier_unknown": "المورد غير موجود أو غير نشط.",
  "badr:purchase_invalid": "عملية الشراء غير صالحة أو ملغاة بالفعل.",
  "badr:amount_invalid": "المبلغ غير صحيح.",
  "badr:overpay": "المبلغ أكبر من المتبقي على الفاتورة.",
  "badr:method_invalid": "طريقة الدفع غير صحيحة.",
  "badr:status_invalid": "حالة الطلب غير صحيحة.",
  "badr:order_invalid": "هذا الطلب غير صالح للعملية (ملغي أو لا يخص هذا العميل).",
  "badr:order_locked": "لا يمكن تعديل هذه البيانات في الطلب مباشرة.",
  "badr:order_has_returns": "لا يمكن إلغاء طلب عليه مرتجعات.",
  "badr:return_quantity_invalid": "كمية المرتجع أكبر من الكمية المباعة.",
  "badr:payment_immutable": "المدفوعات المسجلة لا يمكن تعديلها أو حذفها. سجّل عملية تصحيح بدلًا من ذلك.",
  "badr:category_unknown": "تصنيف المصروف غير موجود.",
  "badr:date_invalid": "التاريخ غير صحيح.",
  "badr:role_invalid": "الدور غير صحيح.",
  "badr:owner_protected": "لا يمكن تعديل حساب المالك أو حذفه.",
  "badr:last_owner": "لا يمكن حذف أو إيقاف آخر مالك للمتجر.",
  "badr:permission_unknown": "صلاحية غير معروفة.",
  "badr:user_unknown": "المستخدم غير موجود في Supabase. أنشئ حسابه أولًا.",
  "badr:log_immutable": "سجل النشاط لا يمكن تعديله.",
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
