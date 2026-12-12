export type Settings = {
  id: number;
  brand_name_ar: string;
  brand_name_en: string;
  tagline_ar: string | null;
  logo_url: string | null;
  whatsapp_number: string;
  phone: string | null;
  email: string | null;
  address_ar: string | null;
  working_hours_ar: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  tiktok_url: string | null;
  announcement_ar: string | null;
  footer_note_ar: string | null;
  seo_title: string | null;
  seo_description: string | null;
};

export type Category = {
  id: string;
  slug: string;
  name_ar: string;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
};

export type Variant = {
  id: string;
  product_id: string;
  label_ar: string | null;
  price: number;
  compare_at_price: number | null;
  unit_ar: string | null;
  min_quantity: number;
  quantity_step: number;
  max_quantity: number | null;
  is_active: boolean;
  sort_order: number;
};

export type ProductImage = { id: string; product_id: string; url: string; sort_order: number };

export type Product = {
  id: string;
  category_id: string | null;
  slug: string;
  name_ar: string;
  description_ar: string | null;
  image_url: string | null;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
  product_variants?: Variant[];
  product_images?: ProductImage[];
  categories?: Pick<Category, "id" | "slug" | "name_ar"> | null;
};

export type Governorate = {
  id: string;
  name_ar: string;
  fee: number | null;
  sort_order: number;
  is_active: boolean;
  delivery_areas?: DeliveryArea[];
};

export type DeliveryArea = {
  id: string;
  governorate_id: string;
  name_ar: string;
  fee: number | null;
  sort_order: number;
  is_active: boolean;
};

export type Offer = {
  id: string;
  title_ar: string;
  code: string | null;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_amount: number;
  max_uses: number | null;
  used_count: number;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
};

export type Banner = {
  id: string;
  title_ar: string | null;
  subtitle_ar: string | null;
  image_url: string | null;
  button_text: string | null;
  button_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  sort_order: number;
};

export type SectionType =
  | "hero"
  | "featured_products"
  | "categories"
  | "features"
  | "about"
  | "banners"
  | "testimonials"
  | "contact"
  | "custom";

export type HomeSection = {
  id: string;
  type: SectionType;
  title: string | null;
  subtitle: string | null;
  body: string | null;
  image_url: string | null;
  button_text: string | null;
  button_url: string | null;
  items: { title: string; text: string }[];
  is_active: boolean;
  sort_order: number;
};

export type Testimonial = {
  id: string;
  customer_name: string;
  body: string;
  rating: number | null;
  is_active: boolean;
  sort_order: number;
};

export type OrderStatus = "pending" | "confirmed" | "preparing" | "shipped" | "delivered" | "cancelled";

export type Order = {
  id: string;
  order_no: number;
  order_code: string;
  customer_name: string;
  phone: string;
  governorate_name: string;
  area_name: string;
  address: string;
  notes: string | null;
  subtotal: number;
  discount_amount: number;
  discount_label: string | null;
  coupon_code: string | null;
  delivery_fee: number | null;
  total: number;
  status: OrderStatus;
  admin_notes: string | null;
  created_at: string;
  order_items?: OrderItem[];
};

export type OrderItem = {
  id: string;
  order_id: string;
  product_name: string;
  variant_label: string | null;
  unit_ar: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
};

/** One priced line returned by the server's quote_order / place_order. */
export type QuoteLine = {
  variant_id: string;
  product_id: string;
  product_name: string;
  variant_label: string | null;
  unit_ar: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
};

export type Quote = {
  lines: QuoteLine[];
  subtotal: number;
  discount: number;
  discount_label: string | null;
  coupon_code: string | null;
  offer_id?: string | null;
  governorate_name: string | null;
  area_name: string | null;
  delivery_fee: number | null;
  delivery_fee_pending: boolean;
  total: number;
};

export type PlacedOrder = Quote & {
  order_code: string;
  order_no: number;
  created_at: string;
  customer_name: string;
  phone: string;
  address: string;
  notes: string | null;
  whatsapp_number: string;
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "قيد الانتظار",
  confirmed: "تم التأكيد",
  preparing: "قيد التجهيز",
  shipped: "تم الشحن",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

export const ORDER_STATUSES: OrderStatus[] = ["pending", "confirmed", "preparing", "shipped", "delivered", "cancelled"];
