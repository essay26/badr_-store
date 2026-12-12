export const PAYMENT_METHODS: { value: string; label: string }[] = [
  { value: "cash", label: "نقدًا" },
  { value: "instapay", label: "إنستاباي" },
  { value: "wallet", label: "محفظة إلكترونية" },
  { value: "bank_transfer", label: "تحويل بنكي" },
  { value: "card", label: "بطاقة" },
  { value: "other", label: "أخرى" },
];
export const methodLabel = (m: string | null | undefined) => PAYMENT_METHODS.find((x) => x.value === m)?.label ?? (m === "cod" ? "الدفع عند الاستلام" : m ?? "—");

export const ROLE_LABELS: Record<string, string> = { owner: "مالك", manager: "مدير", employee: "موظف" };

export const MOVEMENT_LABELS: Record<string, string> = {
  opening: "رصيد افتتاحي",
  purchase: "شراء",
  sale: "بيع",
  sale_return: "مرتجع بيع",
  filling_in: "تعبئة (داخل)",
  filling_out: "تعبئة (خارج)",
  adjust_in: "تسوية بالزيادة",
  adjust_out: "تسوية بالنقص",
  damage: "تالف",
  stocktake: "جرد",
  order_deduct: "خصم طلب",
  order_restore: "إرجاع طلب",
};
