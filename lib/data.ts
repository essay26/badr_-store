import { cache } from "react";
import { createPublicSupabase } from "./supabase/server";
import { isSupabaseConfigured } from "./supabase/env";
import type { Banner, Category, Governorate, HomeSection, Product, Settings, Testimonial } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  id: 1,
  brand_name_ar: "بدر",
  brand_name_en: "BADR",
  tagline_ar: null,
  logo_url: null,
  whatsapp_number: "201036369264",
  phone: null,
  email: null,
  address_ar: null,
  working_hours_ar: null,
  instagram_url: null,
  facebook_url: null,
  tiktok_url: null,
  announcement_ar: null,
  footer_note_ar: null,
  seo_title: null,
  seo_description: null,
};

const PRODUCT_SELECT =
  "id, category_id, slug, name_ar, description_ar, image_url, is_active, is_featured, sort_order, " +
  "product_variants(id, product_id, label_ar, price, compare_at_price, unit_ar, min_quantity, quantity_step, max_quantity, is_active, sort_order), " +
  "product_images(id, product_id, url, sort_order), categories(id, slug, name_ar)";

function sortProduct(p: Product): Product {
  return {
    ...p,
    product_variants: [...(p.product_variants ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    product_images: [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  };
}

/** Never throws: the storefront still renders (empty) if the database is unreachable. */
async function safe<T>(fallback: T, fn: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  if (!isSupabaseConfigured) return fallback;
  try {
    const { data, error } = await fn();
    if (error || data == null) return fallback;
    return data as T;
  } catch {
    return fallback;
  }
}

export const getSettings = cache(async (): Promise<Settings> => {
  const db = createPublicSupabase();
  const row = await safe<Settings | null>(null, () => db.from("settings").select("*").eq("id", 1).maybeSingle());
  return row ? { ...DEFAULT_SETTINGS, ...row } : DEFAULT_SETTINGS;
});

export const getHomeSections = cache(async (): Promise<HomeSection[]> => {
  const db = createPublicSupabase();
  return safe<HomeSection[]>([], () => db.from("home_sections").select("*").order("sort_order"));
});

export const getCategories = cache(async (): Promise<Category[]> => {
  const db = createPublicSupabase();
  return safe<Category[]>([], () => db.from("categories").select("*").order("sort_order"));
});

export const getBanners = cache(async (): Promise<Banner[]> => {
  const db = createPublicSupabase();
  return safe<Banner[]>([], () => db.from("banners").select("*").order("sort_order"));
});

export const getTestimonials = cache(async (): Promise<Testimonial[]> => {
  const db = createPublicSupabase();
  return safe<Testimonial[]>([], () => db.from("testimonials").select("*").order("sort_order"));
});

export async function getProducts(opts: { q?: string; category?: string; featured?: boolean; limit?: number } = {}): Promise<Product[]> {
  const db = createPublicSupabase();
  const rows = await safe<Product[]>([], async () => {
    let query = db.from("products").select(PRODUCT_SELECT).order("sort_order").order("created_at");
    const q = (opts.q ?? "").replace(/[%*,()\\]/g, " ").trim();
    if (q) query = query.ilike("name_ar", `%${q}%`);
    if (opts.featured) query = query.eq("is_featured", true);
    if (opts.limit) query = query.limit(opts.limit);
    return await query;
  });
  let list = rows.map(sortProduct).filter((p) => (p.product_variants ?? []).length > 0);
  if (opts.category) list = list.filter((p) => p.categories?.slug === opts.category);
  return list;
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const db = createPublicSupabase();
  const rows = await safe<Product[]>([], () => db.from("products").select(PRODUCT_SELECT).eq("slug", slug).limit(1));
  const p = rows[0];
  return p ? sortProduct(p) : null;
}

/** Governorates (with their areas) for the checkout dropdowns. */
export async function getDeliveryZones(): Promise<Governorate[]> {
  const db = createPublicSupabase();
  const rows = await safe<Governorate[]>([], () =>
    db.from("governorates").select("id, name_ar, fee, sort_order, is_active, delivery_areas(id, governorate_id, name_ar, fee, sort_order, is_active)").order("sort_order"),
  );
  return rows.map((g) => ({
    ...g,
    delivery_areas: [...(g.delivery_areas ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.name_ar.localeCompare(b.name_ar, "ar")),
  }));
}

/** Lowest active price of a product, and whether it has several prices. */
export function priceInfo(p: Product): { from: number; multiple: boolean; compareAt: number | null } {
  const vs = p.product_variants ?? [];
  if (vs.length === 0) return { from: 0, multiple: false, compareAt: null };
  const cheapest = vs.reduce((a, b) => (b.price < a.price ? b : a));
  return { from: cheapest.price, multiple: vs.length > 1, compareAt: cheapest.compare_at_price };
}
