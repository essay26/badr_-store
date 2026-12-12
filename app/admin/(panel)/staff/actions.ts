"use server";

import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { getStaff } from "@/lib/admin/staff";
import { friendlyError } from "@/lib/errors";

export type CreateStaffInput = {
  email: string;
  password: string;
  fullName: string;
  role: "manager" | "employee";
  isActive: boolean;
  permissions: string[];
};
export type CreateStaffResult = { ok: true; userId: string } | { ok: false; error: string; code?: "no_service_key" };

/**
 * Owner-only. Creates the login (Supabase Auth) with the service key, which exists ONLY here on the server,
 * then registers the person through staff_save using the OWNER's own session (so the database re-checks ownership).
 */
export async function createStaffLogin(input: CreateStaffInput): Promise<CreateStaffResult> {
  const me = await getStaff();
  if (!me || !me.isActive || me.role !== "owner") return { ok: false, error: "هذا الإجراء للمالك فقط." };

  const email = String(input?.email ?? "").trim().toLowerCase();
  const password = String(input?.password ?? "");
  const fullName = String(input?.fullName ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "البريد الإلكتروني غير صحيح." };
  if (password.length < 8) return { ok: false, error: "كلمة المرور يجب ألا تقل عن 8 أحرف." };
  if (fullName.length < 2) return { ok: false, error: "اكتب اسم الموظف (حرفان على الأقل)." };
  if (input.role !== "manager" && input.role !== "employee") return { ok: false, error: "الدور غير صحيح." };
  const permissions = Array.isArray(input.permissions) ? input.permissions.filter((p) => typeof p === "string") : [];

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey || !SUPABASE_URL) {
    return {
      ok: false,
      code: "no_service_key",
      error:
        "إنشاء حساب الدخول تلقائيًا غير مفعّل: أضف المتغير SUPABASE_SERVICE_ROLE_KEY في إعدادات Vercel (Environment Variables) كمتغير للخادم فقط، بدون البادئة NEXT_PUBLIC، ثم أعد النشر. أو أنشئ المستخدم يدويًا من Supabase ثم الصق معرّفه.",
    };
  }

  const admin = createClient(SUPABASE_URL, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data?.user) {
    const msg = error?.message ?? "";
    if (/already|registered|exists/i.test(msg)) return { ok: false, error: "هذا البريد مسجّل بالفعل. استخدم خيار «لصق معرّف مستخدم موجود»." };
    if (/password/i.test(msg)) return { ok: false, error: "كلمة المرور ضعيفة. اختر كلمة أقوى." };
    return { ok: false, error: "تعذّر إنشاء الحساب. تحقق من البيانات وحاول مرة أخرى." };
  }
  const userId = data.user.id;

  const db = await createServerSupabase();
  const { error: rpcErr } = await db.rpc("staff_save", {
    p_user_id: userId,
    p_full_name: fullName,
    p_role: input.role,
    p_is_active: input.isActive !== false,
    p_permissions: permissions,
  });
  if (rpcErr) {
    // Do not leave a login that belongs to nobody.
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    return { ok: false, error: friendlyError(rpcErr) };
  }
  return { ok: true, userId };
}
