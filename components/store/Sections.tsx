import Link from "next/link";
import type { Banner, Category, HomeSection, Product, Settings, Testimonial } from "@/lib/types";
import { safeHref } from "@/lib/format";
import { whatsappLink } from "@/lib/whatsapp";
import { ImagePlaceholder, OliveBranch } from "./Brand";
import { ContactList, SocialLinks } from "./Footer";
import { ProductCard } from "./ProductCard";
import { ArrowLeftIcon, StarIcon, WhatsAppIcon } from "./icons";

export type HomeData = {
  settings: Settings;
  featured: Product[];
  categories: Category[];
  banners: Banner[];
  testimonials: Testimonial[];
};

function SectionHead({ title, subtitle, action }: { title: string | null; subtitle?: string | null; action?: { href: string; label: string } }) {
  if (!title) return null;
  return (
    <div className="mb-10 flex flex-wrap items-end justify-between gap-4 sm:mb-14">
      <div className="max-w-2xl">
        <h2 className="text-3xl sm:text-5xl">{title}</h2>
        {subtitle && <p className="mt-3 text-lg text-olive-800/80">{subtitle}</p>}
      </div>
      {action && (
        <Link href={safeHref(action.href)} className="group inline-flex items-center gap-2 font-medium text-olive-800 hover:text-gold-600">
          {action.label}
          <ArrowLeftIcon className="transition group-hover:-translate-x-1" />
        </Link>
      )}
    </div>
  );
}

export function Hero({ s }: { s: HomeSection }) {
  return (
    <section className="hero-field relative isolate overflow-hidden text-cream">
      <div className="container-x relative grid min-h-[620px] items-center gap-10 py-16 sm:min-h-[700px] lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
        <div className="relative z-10 max-w-2xl animate-rise">
          <h1 className="text-[44px] leading-[1.2] text-cream sm:text-6xl lg:text-7xl">{s.title}</h1>
          {s.subtitle && <p className="mt-6 max-w-xl text-lg leading-9 text-cream/80 sm:text-xl">{s.subtitle}</p>}
          {s.button_text && (
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link href={safeHref(s.button_url || "/products")} className="btn btn-gold px-9 py-4 text-base">
                {s.button_text}
              </Link>
            </div>
          )}
        </div>

        {/* The full moon (بدر): holds the hero photo when one is uploaded. */}
        <div className="relative mx-auto aspect-square w-full max-w-[460px] lg:max-w-[520px]" style={{ animationDelay: ".15s" }}>
          <div className="absolute inset-[6%] animate-rise rounded-full bg-gradient-to-br from-gold-300 via-gold to-gold-700 shadow-[0_0_120px_30px_rgba(201,168,92,.22)]" />
          {s.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.image_url} alt="" className="absolute inset-[6%] h-[88%] w-[88%] animate-fade rounded-full object-cover" />
          )}
          {!s.image_url && <OliveBranch className="absolute -bottom-6 -start-10 h-[115%] w-[115%] animate-drift opacity-95 [filter:drop-shadow(0_10px_20px_rgba(0,0,0,.35))]" leaf="#8a9e4e" olive="#1f2713" />}
          <div className="pointer-events-none absolute inset-[6%] rounded-full ring-1 ring-inset ring-cream/25" />
        </div>
      </div>
      <div className="rule-gold" />
    </section>
  );
}

export function FeaturedProducts({ s, products }: { s: HomeSection; products: Product[] }) {
  if (products.length === 0) return null;
  return (
    <section className="section-y">
      <div className="container-x">
        <SectionHead title={s.title} subtitle={s.subtitle} action={s.button_text ? { href: s.button_url || "/products", label: s.button_text } : undefined} />
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-7 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </div>
    </section>
  );
}

export function Categories({ s, categories }: { s: HomeSection; categories: Category[] }) {
  if (categories.length === 0) return null;
  return (
    <section className="section-y bg-beige-100/60">
      <div className="container-x">
        <SectionHead title={s.title} subtitle={s.subtitle} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => (
            <Link key={c.id} href={`/products?category=${encodeURIComponent(c.slug)}`} className="group relative block aspect-[16/10] overflow-hidden rounded-[22px] bg-olive-800">
              {c.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.image_url} alt="" loading="lazy" className="h-full w-full object-cover opacity-80 transition duration-700 group-hover:scale-105" />
              ) : (
                <div className="absolute inset-0 pattern-leaf opacity-70" />
              )}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-olive-950/85 to-transparent p-6 font-display text-3xl text-cream">{c.name_ar}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Features({ s }: { s: HomeSection }) {
  const items = Array.isArray(s.items) ? s.items : [];
  if (items.length === 0) return null;
  return (
    <section className="section-y bg-olive-900 text-cream">
      <div className="container-x">
        {s.title && (
          <h2 className="mb-12 text-3xl text-cream sm:mb-16 sm:text-5xl">{s.title}</h2>
        )}
        <ul className="grid gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((it, i) => (
            <li key={i} className="border-gold/30 sm:max-lg:[&:nth-child(even)]:border-s sm:max-lg:[&:nth-child(even)]:ps-7 lg:border-s lg:ps-7 lg:first:border-s-0 lg:first:ps-0">
              <h3 className="font-display text-2xl text-gold-300">{it.title}</h3>
              <p className="mt-3 leading-8 text-cream/75">{it.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function About({ s }: { s: HomeSection }) {
  return (
    <section id="about" className="section-y scroll-mt-20">
      <div className="container-x grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
        <div className="relative aspect-[5/4] overflow-hidden rounded-[28px] bg-beige-100">
          {s.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.image_url} alt={s.title ?? ""} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <>
              <ImagePlaceholder />
              <OliveBranch className="absolute inset-0 h-full w-full opacity-60" leaf="#869a4a" />
            </>
          )}
        </div>
        <div>
          {s.title && <h2 className="text-3xl sm:text-5xl">{s.title}</h2>}
          {s.body && <p className="mt-6 whitespace-pre-line text-lg leading-9 text-olive-800">{s.body}</p>}
          {s.button_text && (
            <Link href={safeHref(s.button_url)} className="btn btn-outline mt-8">
              {s.button_text}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export function Banners({ banners }: { banners: Banner[] }) {
  if (banners.length === 0) return null;
  return (
    <section className="pb-4">
      <div className="container-x grid gap-5 md:grid-cols-2">
        {banners.map((b) => (
          <div key={b.id} className="relative flex min-h-[260px] items-end overflow-hidden rounded-[26px] bg-olive-800">
            {b.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.image_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-olive-950/85 via-olive-950/30 to-transparent" />
            <div className="relative z-10 p-7 text-cream">
              {b.title_ar && <h3 className="font-display text-3xl text-cream">{b.title_ar}</h3>}
              {b.subtitle_ar && <p className="mt-2 text-cream/85">{b.subtitle_ar}</p>}
              {b.button_text && (
                <Link href={safeHref(b.button_url)} className="btn btn-gold btn-sm mt-5">
                  {b.button_text}
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Testimonials({ s, items }: { s: HomeSection; items: Testimonial[] }) {
  if (items.length === 0) return null;
  return (
    <section className="section-y bg-beige-100/60">
      <div className="container-x">
        <SectionHead title={s.title} subtitle={s.subtitle} />
        <div className="grid gap-6 md:grid-cols-3">
          {items.map((t) => (
            <figure key={t.id} className="flex flex-col rounded-[22px] border border-beige-300/70 bg-cream-50 p-7">
              {t.rating != null && (
                <div className="mb-4 flex gap-1 text-gold" aria-label={`${t.rating} من 5`}>
                  {Array.from({ length: t.rating }).map((_, i) => (
                    <StarIcon key={i} />
                  ))}
                </div>
              )}
              <blockquote className="flex-1 text-lg leading-9 text-olive-900">{t.body}</blockquote>
              <figcaption className="mt-5 font-medium text-olive-800">{t.customer_name}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Contact({ s, settings }: { s: HomeSection; settings: Settings }) {
  return (
    <section id="contact" className="section-y scroll-mt-20">
      <div className="container-x grid gap-10 rounded-[32px] bg-beige-100 p-8 sm:p-14 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          {s.title && <h2 className="text-3xl sm:text-5xl">{s.title}</h2>}
          {s.subtitle && <p className="mt-3 text-lg text-olive-800/80">{s.subtitle}</p>}
          <div className="mt-8">
            <ContactList s={settings} tone="dark" />
          </div>
        </div>
        <div className="flex flex-col items-start gap-5">
          <a href={whatsappLink(settings.whatsapp_number)} target="_blank" rel="noopener noreferrer" className="btn btn-primary gap-3 px-9 py-4 text-base">
            <WhatsAppIcon className="h-6 w-6" />
            تحدث معنا على واتساب
          </a>
          <div className="[&_a]:border-olive-800/25 [&_a]:text-olive-800">
            <SocialLinks s={settings} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Custom({ s }: { s: HomeSection }) {
  return (
    <section className="section-y">
      <div className="container-x grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
        {s.image_url && (
          <div className="aspect-[5/4] overflow-hidden rounded-[28px] bg-beige-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.image_url} alt={s.title ?? ""} loading="lazy" className="h-full w-full object-cover" />
          </div>
        )}
        <div className={s.image_url ? "" : "lg:col-span-2 mx-auto max-w-3xl text-center"}>
          {s.title && <h2 className="text-3xl sm:text-5xl">{s.title}</h2>}
          {s.subtitle && <p className="mt-3 text-lg text-olive-800/80">{s.subtitle}</p>}
          {s.body && <p className="mt-6 whitespace-pre-line text-lg leading-9 text-olive-800">{s.body}</p>}
          {s.button_text && (
            <Link href={safeHref(s.button_url)} className="btn btn-primary mt-8">
              {s.button_text}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

/** Renders one CMS-managed homepage section. */
export function renderSection(s: HomeSection, d: HomeData) {
  switch (s.type) {
    case "hero":
      return <Hero key={s.id} s={s} />;
    case "featured_products":
      return <FeaturedProducts key={s.id} s={s} products={d.featured} />;
    case "categories":
      return <Categories key={s.id} s={s} categories={d.categories} />;
    case "features":
      return <Features key={s.id} s={s} />;
    case "about":
      return <About key={s.id} s={s} />;
    case "banners":
      return <Banners key={s.id} banners={d.banners} />;
    case "testimonials":
      return <Testimonials key={s.id} s={s} items={d.testimonials} />;
    case "contact":
      return <Contact key={s.id} s={s} settings={d.settings} />;
    case "custom":
      return <Custom key={s.id} s={s} />;
    default:
      return null;
  }
}
