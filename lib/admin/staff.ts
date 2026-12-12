import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";

export type StaffInfo = {
  userId: string;
  email: string;
  role: "owner" | "manager" | "employee";
  fullName: string | null;
  isActive: boolean;
  permissions: string[];
};

/** Current staff member (or null when not logged in / not staff). Reads only the caller's own rows (RLS). */
export async function getStaff(): Promise<StaffInfo | null> {
  const db = await createServerSupabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return null;
  const { data: row } = await db.from("admins").select("role, full_name, is_active").eq("user_id", user.id).maybeSingle();
  if (!row) return null;
  const { data: perms } = await db.from("staff_permissions").select("permission").eq("user_id", user.id);
  return {
    userId: user.id,
    email: user.email ?? "",
    role: ((row as { role?: string }).role as StaffInfo["role"]) ?? "employee",
    fullName: (row as { full_name?: string | null }).full_name ?? null,
    isActive: (row as { is_active?: boolean }).is_active !== false,
    permissions: ((perms ?? []) as { permission: string }[]).map((p) => p.permission),
  };
}

export function staffCan(s: StaffInfo, perm: string): boolean {
  return s.role === "owner" || s.permissions.includes(perm);
}

/**
 * Page guard for server components. Sends the user to the "no access" page when they lack any of the
 * permissions. The database enforces the same rule again, so this is only about showing a clear message.
 */
export async function requirePerm(...perms: string[]): Promise<StaffInfo> {
  const s = await getStaff();
  if (!s || !s.isActive) redirect("/admin/login");
  if (perms.length > 0 && !perms.some((p) => staffCan(s, p))) redirect("/admin/no-access");
  return s;
}

export async function requireOwner(): Promise<StaffInfo> {
  const s = await getStaff();
  if (!s || !s.isActive) redirect("/admin/login");
  if (s.role !== "owner") redirect("/admin/no-access");
  return s;
}
