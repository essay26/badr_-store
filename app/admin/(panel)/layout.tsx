import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getStaff } from "@/lib/admin/staff";
import { AdminShell, SignOutButton } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured) {
    return <p className="p-10 text-center">لم يتم ربط Supabase بعد. راجع ملف README.</p>;
  }
  const db = await createServerSupabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) redirect("/admin/login");

  // Being logged in is not enough: the account must be an ACTIVE staff member (admins table).
  const staff = await getStaff();
  if (!staff || !staff.isActive) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-5 px-6 text-center">
        <h1 className="text-3xl">لا تملك صلاحية الدخول</h1>
        <p className="max-w-md text-olive-800/80">
          {staff && !staff.isActive
            ? `تم إيقاف هذا الحساب (${user.email}). تواصل مع مالك المتجر لإعادة تفعيله.`
            : `هذا الحساب (${user.email}) ليس ضمن فريق المتجر. اطلب من المالك إضافتك، أو سجّل الدخول بحساب آخر.`}
        </p>
        <SignOutButton className="btn btn-primary" />
      </main>
    );
  }

  return (
    <AdminShell email={staff.email} name={staff.fullName} role={staff.role} permissions={staff.permissions}>
      {children}
    </AdminShell>
  );
}
