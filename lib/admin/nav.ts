// Single source of truth for the admin menu and which permission each section needs.
// The database (RLS + functions) is the real lock; this only hides/guards the UI.
export type NavItem = { href: string; label: string; perms?: string[]; exact?: boolean; ownerOnly?: boolean };
export type NavGroup = { title: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    title: "الإدارة",
    items: [
      { href: "/admin", label: "لوحة المعلومات", exact: true },
      { href: "/admin/reports", label: "التقارير", perms: ["reports.view"] },
      { href: "/admin/treasury", label: "الخزينة", perms: ["finance.view"] },
    ],
  },
  {
    title: "المبيعات والعملاء",
    items: [
      { href: "/admin/sales", label: "المبيعات والفواتير", perms: ["sales.view"] },
      { href: "/admin/returns", label: "المرتجعات", perms: ["sales.view"] },
      { href: "/admin/customers", label: "العملاء", perms: ["customers.view"] },
      { href: "/admin/orders", label: "طلبات المتجر", perms: ["sales.view"] },
    ],
  },
  {
    title: "المخزون والمشتريات",
    items: [
      { href: "/admin/inventory", label: "المخزون", perms: ["inventory.view"] },
      { href: "/admin/filling", label: "تعبئة زيت الزيتون", perms: ["inventory.view"] },
      { href: "/admin/suppliers", label: "الموردون", perms: ["suppliers.view"] },
      { href: "/admin/purchases", label: "المشتريات", perms: ["suppliers.view"] },
      { href: "/admin/expenses", label: "المصروفات", perms: ["expenses.view"] },
    ],
  },
  {
    title: "المتجر",
    items: [
      { href: "/admin/products", label: "المنتجات", perms: ["products.view"] },
      { href: "/admin/categories", label: "التصنيفات", perms: ["store.manage"] },
      { href: "/admin/delivery", label: "التوصيل", perms: ["store.manage"] },
      { href: "/admin/offers", label: "العروض والخصومات", perms: ["store.manage"] },
      { href: "/admin/homepage", label: "الصفحة الرئيسية", perms: ["store.manage"] },
      { href: "/admin/banners", label: "البانرات", perms: ["store.manage"] },
      { href: "/admin/testimonials", label: "آراء العملاء", perms: ["store.manage"] },
      { href: "/admin/settings", label: "إعدادات المتجر", perms: ["store.manage"] },
    ],
  },
  {
    title: "الفريق",
    items: [
      { href: "/admin/staff", label: "الموظفون والصلاحيات", ownerOnly: true },
      { href: "/admin/activity", label: "سجل النشاط", perms: ["logs.view"] },
    ],
  },
];

/** Required permission(s) for a path, used by the layout-level guard helpers. */
export function canSee(item: NavItem, role: string, perms: string[]): boolean {
  if (role === "owner") return true;
  if (item.ownerOnly) return false;
  if (!item.perms || item.perms.length === 0) return true;
  return item.perms.some((p) => perms.includes(p));
}
