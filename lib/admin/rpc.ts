"use client";

import { useRef } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";

/** New random key. The database remembers it, so a retry of the SAME action can never be applied twice. */
export function newIdemKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `k${Date.now()}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/**
 * One idempotency key per "form attempt". Call `.get()` when submitting; call `.reset()` only after a SUCCESS
 * (so a double-click or a retry after a network error re-sends the same key and is not applied twice).
 */
export function useIdemKey() {
  const ref = useRef<string | null>(null);
  return {
    get: () => (ref.current ??= newIdemKey()),
    reset: () => {
      ref.current = null;
    },
  };
}

export type RpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Calls a database function with the logged-in user's session (never a service key). */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<RpcResult<T>> {
  try {
    const { data, error } = await getBrowserSupabase().rpc(fn, args);
    if (error) return { ok: false, error: friendlyError(error) };
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, error: friendlyError(e as { message?: string }) };
  }
}

/** Arabic-friendly number parsing for form inputs (accepts ٠١٢ digits and the Arabic decimal comma). */
export function num(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = v
    .trim()
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace("٫", ".")
    .replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
