"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabase } from "@/lib/supabase/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { error: err } = await getBrowserSupabase().auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      setBusy(false);
      setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
      return;
    }
    // Record the login in the activity log (best effort; never blocks sign-in).
    try { await getBrowserSupabase().rpc("log_login"); } catch { /* ignore */ }
    router.replace("/admin");
    router.refresh();
  }

  return (
    <main className="hero-field flex min-h-screen items-center justify-center px-5 py-12">
      <form onSubmit={submit} className="w-full max-w-md rounded-[28px] bg-cream-100 p-8 shadow-lift sm:p-10">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 block h-12 w-12 rounded-full bg-gradient-to-br from-gold-300 to-gold-600" aria-hidden />
          <h1 className="text-3xl">لوحة تحكم بدر</h1>
          <p className="mt-2 text-sm text-olive-800/70">سجّل الدخول لإدارة المتجر</p>
        </div>
        <div className="space-y-5">
          <div>
            <label htmlFor="email" className="field-label">البريد الإلكتروني</label>
            <input id="email" type="email" className="field ltr text-end" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="password" className="field-label">كلمة المرور</label>
            <input id="password" type="password" className="field ltr text-end" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={busy} className="btn btn-primary w-full py-3.5">
            {busy ? "جارٍ الدخول…" : "تسجيل الدخول"}
          </button>
        </div>
      </form>
    </main>
  );
}
