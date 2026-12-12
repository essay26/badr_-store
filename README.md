# بدر | BADR — Online store

A complete Arabic (RTL) e-commerce site for BADR: storefront, cart, WhatsApp ordering and an admin dashboard.
Built with **Next.js 15 (App Router) + Tailwind CSS 3 + Supabase** (database, login, image storage).

> **Read this first — what was and was not tested.** This project was written in an environment with no internet,
> so `npm install` / `next build` could **not** be run there. What *was* verified: the whole SQL schema and checkout
> logic against a real PostgreSQL 16 (including attacks as a visitor and as a non-admin), a TypeScript type-check of every
> file (framework types stubbed), an independent security review, and the visual design in a real browser
> (`preview/index.html`). The first `npm install && npm run dev` on your machine is the first real run of the Next.js
> code — if anything fails, send me the error text and I will fix it.

> **ERP upgrade (inventory, CRM, sales, finance, staff):** database part is in `supabase/migrations/` (start with `RUN_MIGRATIONS_AR.md`; always run the backup in `supabase/backup/` first).

> **Complete beginner?** Open `BEGINNER_GUIDE.md` instead: every click explained in plain language.

---

## 1. What you get

| Area | What it does |
|---|---|
| Storefront | Arabic RTL homepage (hero, featured products, why BADR, about, testimonials, contact), product catalog with search and category filters, product pages with sizes/variants, cart, checkout |
| WhatsApp ordering | The order is saved in the database, then WhatsApp opens with a complete Arabic message (name, phone, address, products, quantities, prices, discount, delivery fee, total) addressed to your number |
| Admin dashboard (`/admin`) | Overview (orders, sales, products, recent orders), products + sizes + images, categories, orders + status, delivery fees by governorate/area, offers and coupon codes, homepage sections and banners, testimonials, store settings (name, logo, WhatsApp, contact) |
| Security | Row Level Security on every table, admin allow-list, server-side price calculation, input validation, no secret keys anywhere in the code |

Starting data (`supabase/seed.sql`) contains **only what you gave me**: olive oil 1 L = 380, 500 ml = 200, 250 ml = 100,
bulk = 330 EGP/kg (minimum 5 kg); thyme "الثمن" = 35, "الربع" = 70; wild hanzal = 10; Sinai Ajwa dates 450 g = 120.
No descriptions, certifications or health claims were invented, and **delivery fees are empty** until you set them.

## 2. Run it on your computer (10 minutes)

1. Install **Node.js 20 LTS** from nodejs.org.
2. In this folder run: `npm install`
3. Do the Supabase setup (section 3), then copy `.env.example` to `.env.local` and paste your two values.
4. `npm run dev` and open http://localhost:3000 (admin: http://localhost:3000/admin).

## 3. Supabase setup

1. Create a free account and a **New project** at supabase.com. Choose the region closest to Egypt (e.g. Frankfurt or Paris). Save the database password somewhere safe — you will not need it in the website.
2. **Create the tables:** open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, press **Run**. Then do the same with `supabase/seed.sql`.
   Both can be re-run safely.
3. **Get the two keys:** **Project Settings → API** (called *API Keys* in newer dashboards).
   Copy the **Project URL** and the **publishable key** (starts with `sb_publishable_…`; the older *anon* key also works).
   These two go in `.env.local` / Vercel. They are *public by design*: security comes from Row Level Security, not from hiding them.
   **Never** copy the `service_role` / *secret* key anywhere in this project — the site does not need it.
4. **Switch off public sign-up** (important): **Authentication → Sign In / Providers → Email** → turn **off** *"Allow new users to sign up"*.
   Even if left on, strangers could not do anything (RLS only trusts the admin list) — but there is no reason to leave it open.
5. The image bucket `media` is created by `schema.sql` (public to read, only admins can upload).

## 4. Create the first admin account (securely)

1. In Supabase: **Authentication → Users → Add user → Create new user**. Enter *your* email and a long unique password
   (a password manager's 16+ character password). Tick **Auto Confirm User**.
2. Open `supabase/create_first_admin.sql`, replace `your-email@example.com` with that same email, paste it in **SQL Editor** and **Run**. It should show one row.
3. Open `/admin`, sign in. Anyone who signs in but is **not** in the `admins` table sees "no access" and can change nothing, even by calling the database directly.

To add another admin later: create the user in the dashboard, then run the same snippet with their email.
To remove one: `delete from public.admins where user_id = (select id from auth.users where email = '…');`

## 5. Deploy and connect your domain

1. Put this folder in a **private GitHub repository** (`.env.local` is already git-ignored).
2. At vercel.com: **Add New → Project →** import the repo (it detects Next.js). Under **Environment Variables** add
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (paste the publishable/anon key) and `NEXT_PUBLIC_SITE_URL` (your final `https://…` address). Deploy.
3. **Custom domain:** Vercel project → **Settings → Domains → Add** → type your domain (e.g. `badr-store.com`). Vercel shows the exact DNS records
   (normally an **A** record for the root domain and a **CNAME** for `www`). Add them at the company where you bought the domain, wait 5–60 minutes, and HTTPS is issued automatically.
4. Supabase → **Authentication → URL Configuration:** set **Site URL** to your domain.
5. Changed an environment variable? **Redeploy** (the values are baked in at build time).

Any host that runs Next.js works (Netlify, a VPS with `npm run build && npm start`); Vercel is simply the shortest path.

## 6. Running the store (no code)

* **Products → Add**: name, category, description (optional), images, and one row per size with its own price. Single-price products: leave the size name empty.
  *Advanced options* on a size: old price (shown struck through), unit (e.g. كجم for weight sales), minimum order, step, maximum.
  Bulk olive oil is already set up as unit = كجم, minimum = 5, price 330 per kg.
* **Deactivate** a product with its toggle (hidden, not deleted). **Featured** products appear on the homepage.
* **Orders:** open an order to see customer data, change status (pending → confirmed → shipped → delivered / cancelled), add private notes, or message the customer on WhatsApp.
* **Delivery:** set a fee per governorate; add areas with their own fees if you want. Empty fee = customer sees "تُحدد عند التأكيد" and the order is saved with no fee for you to confirm.
  Use *Quick uniform fee* to fill many governorates at once, and switch off governorates you do not serve.
* **Offers:** a percent or fixed discount, with optional code, minimum order, dates, and a maximum number of uses. No code = applied automatically to qualifying orders. One discount per order.
* **Homepage:** reorder, hide, edit or add sections (custom text/image blocks, extra feature lists, category tiles). **Banners** appear under the hero.
* **Testimonials:** the section stays hidden until you add a real one.
* **Settings:** brand name, logo, WhatsApp number (type `01…`, it is converted automatically), phone, email, address, social links, top announcement bar.

## 7. Before you launch — checklist

- [ ] Upload real product photos and your logo (until then, a quiet brand placeholder is shown — never stock photos).
- [ ] Set delivery fees (Dashboard → التوصيل) and switch off governorates you do not deliver to.
- [ ] Fill About text, contact details and social links (empty items are simply not shown).
- [ ] Make a test order, check the WhatsApp message, then delete the test order in the dashboard.
- [ ] Sign-up disabled in Supabase; strong admin password.
- [ ] Free Supabase projects **pause after about a week with no activity**, which would take the shop offline. Visit the site regularly, or upgrade the plan before real traffic.

## 8. Security notes

* The browser only holds the public key. Every table has RLS; visitors can read only active catalogue data. **Orders, order items, coupon codes and the admin list are unreadable to visitors.**
* Orders are created only through the database function `place_order`: it validates name, Egyptian mobile number, address and area, re-reads every price from the database, applies the discount and delivery fee itself, and rate-limits 5 orders per phone per hour. The browser cannot choose a price.
* `/admin` is protected twice: middleware (needs a session) and the `admins` table (needs to be listed). The database enforces it again on every write.
* Spam orders: there is deliberately no shop-wide cap (it would let one attacker block all customers). If you get fake orders, add **Cloudflare Turnstile** (free) in front of checkout, or delete them from the dashboard.
* Coupon codes can be guessed by repeated attempts; use long codes and a *maximum uses* limit for valuable ones.

## 9. Project map

```
supabase/schema.sql         tables, RLS, order functions, storage rules   (run first)
supabase/seed.sql           your starting products/prices, governorates, homepage content
supabase/create_first_admin.sql
app/(store)/                storefront pages (home, products, cart, checkout, order-success)
app/admin/                  login + dashboard pages
components/store|admin/     UI pieces
lib/                        Supabase clients, WhatsApp message builder, formatting, data access
middleware.ts               protects /admin
preview/index.html          standalone interactive design preview (no setup needed)
```

## 10. Business details still needed from you (nothing was invented)

1. **Product photos** and your **logo** (upload in the dashboard, or send them to me).
2. **Delivery fees** per governorate/area, and which governorates you serve.
3. **Thyme sizes:** what weights are الثمن and الربع? Names are kept exactly until you confirm. Is the product dried thyme (زعتر) as named here?
4. **Wild hanzal:** is 10 EGP per piece, bag or weight?
5. **Bulk olive oil:** does "above 5 kg" include exactly 5 kg? It is set as minimum 5 kg; change it in the product's size options.
6. **Descriptions** for each product, and your **About** story (only the one-line "Egyptian brand" sentence exists now).
7. **Real customer testimonials**, email, address, working hours, Instagram/Facebook/TikTok links.
8. Your **domain name** and whether you want an English version later.
