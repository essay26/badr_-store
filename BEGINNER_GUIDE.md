# BADR store: beginner's guide to going live

You do not need to know programming. You only copy, paste and click.
Total time: about 60-90 minutes the first time. Everything below is free except your domain name (and possibly Vercel, see Part 5).

**What each service does (in plain words)**

| Name | What it is | Why you need it |
|---|---|---|
| **Supabase** | A secure online database | Stores your products, prices, orders, photos and your admin login |
| **GitHub** | An online folder for the website files | Vercel reads your files from here |
| **Vercel** | A web host | Puts the website on the internet, with an address anyone can open |

> **Honest note:** the website code was checked as far as possible in my work environment, but it has never been started with the real Next.js tools (I had no internet there). Your first deployment is its first real run. If any step shows a red error, copy the error text and send it to me. I will fix it. Nothing you do here can damage anything: you can always retry.

---

## Part 0: Prepare

1. Use a computer (not a phone) for the setup. Chrome or Edge works best.
2. Unzip **BADR store.zip** (right-click, Extract All). You get a folder called `badr-store`.
   **Open that folder.** You should see files such as `package.json`, `README.md` and folders named `app`, `components`, `lib`, `supabase`. These are the files you will use.
3. Choose an email you will keep for years. You will use it for all three services.
4. Prepare a **very strong admin password** (16+ characters). A password manager is best. Do not reuse any other password.

---

## Part 1: Supabase (database, login, photos)

### 1.1 Create the project
1. Go to **supabase.com** and click **Start your project**. Sign up (GitHub or email).
2. Click **New project**.
3. Fill in:
   - **Name:** `badr`
   - **Database password:** click *Generate a password* and **save it somewhere safe**. The website does not need it, but you might later.
   - **Region:** choose the closest to Egypt (Frankfurt or Paris).
4. Click **Create new project** and wait 1-2 minutes until the dashboard appears.

### 1.2 Create the tables (copy and paste only)
1. In the left menu click **SQL Editor**, then **New query**.
2. On your computer open the file `supabase/schema.sql` from the badr-store folder with Notepad (right-click, Open with, Notepad).
3. Select everything (Ctrl+A), copy (Ctrl+C), go back to Supabase, paste (Ctrl+V) into the big box.
4. Click **Run** (bottom right). You should see **Success**. (If it asks about "destructive operations", it is safe on a new project: confirm.)
5. Click **New query** again. Do the same with `supabase/seed.sql`. This adds your starting products and prices, the 27 governorates and the homepage content.
6. Check: left menu **Table Editor** -> **products**. You should see 4 products.

### 1.3 Copy the two website keys
1. Left menu: **Project Settings** (gear icon) -> **API Keys** (older dashboards say **API**).
2. Copy and keep in a Notepad file:
   - **Project URL** (looks like `https://abcdxyz.supabase.co`)
   - **Publishable key** (starts with `sb_publishable_`), or the older **anon** key.
3. These two are *meant* to be public, so they are safe to use in the website.
   **NEVER copy the `service_role` / `secret` key anywhere.** The website does not need it.

### 1.4 Turn off public sign-up
1. **Authentication** -> **Sign In / Providers** (or **Providers**) -> **Email**.
2. Turn **OFF** "Allow new users to sign up". Click **Save**.
This means nobody can create an account on your store. Only you (below) can.

---

## Part 2: Create your admin account (secure)

1. Supabase -> **Authentication** -> **Users** -> **Add user** -> **Create new user**.
2. Type **your email** and your **strong password**. Tick **Auto Confirm User**. Click **Create user**.
3. In the badr-store folder open `supabase/create_first_admin.sql` with Notepad.
4. Replace `your-email@example.com` with your exact email (keep the quote marks `' '`). Copy all the text.
5. Supabase -> **SQL Editor** -> **New query** -> paste -> **Run**.
6. You should see **one row** showing your email. That means you are now the store administrator.

**Why this is secure:** being able to log in is not enough. The database only lets people on the `admins` list change anything, and the website's `/admin` pages are locked twice (once by the website, once by the database). Your password is stored only inside Supabase, never in the website files.

To add a second admin later: create their user the same way and run the same SQL with their email.

---

## Part 3: Put the files on GitHub

1. Go to **github.com**, sign up, then click **+** (top right) -> **New repository**.
2. Name: `badr-store`. Choose **Private**. Click **Create repository**.
3. On the next page click the link **uploading an existing file**.
4. Open your unzipped `badr-store` folder, select **everything inside it** (Ctrl+A) and drag it into the GitHub page.
   - Drag the *contents*, not the outer `badr-store` folder itself. After uploading, GitHub must show `package.json` directly in the list, not inside another folder.
   - GitHub accepts about 100 files per upload. If it complains, upload in two rounds (for example first the folders `app` and `components`, then the rest), clicking **Commit changes** after each.
5. Click **Commit changes**.
6. Check that you see `package.json`, `app`, `components`, `lib`, `supabase` in the list.

(Your secret settings are not in these files. The file `.env.example` only has empty examples.)

---

## Part 4: Deploy on Vercel

1. Go to **vercel.com** -> **Sign Up** -> **Continue with GitHub**.
2. Click **Add New...** -> **Project**. Find `badr-store` and click **Import** (allow Vercel to see your GitHub repositories if asked).
3. Leave "Framework Preset" as **Next.js**. Leave "Root Directory" as it is.
4. Open **Environment Variables** and add these three (Name, then Value, then **Add**):

   | Name (copy exactly) | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | your Project URL from step 1.3 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your publishable (or anon) key from step 1.3 |
   | `NEXT_PUBLIC_SITE_URL` | you do not know it yet: type `https://example.com` for now and fix it in Part 6 |

5. Click **Deploy**. Wait 2-4 minutes. Confetti means success.
6. Vercel now shows your **public address**, something like `https://badr-store-xxxx.vercel.app`. **That is your website's URL.** Click it.

**If the deploy fails (red "Build Error"):** click the failed deployment, copy the last 20-30 lines of red text, and send them to me.

### Your public website URL
I cannot create this for you: only your own Vercel account can publish the site, and your account is private to you. When Part 4 finishes, Vercel shows the address. Send me that link and I will help you check it.

---

## Part 5: One important thing about Vercel's free plan

Vercel's free **Hobby** plan has historically been meant for personal, non-commercial projects. A shop that sells products is commercial. I could not confirm the current exact wording, so please read [Vercel's Fair Use Guidelines](https://vercel.com/docs/limits/fair-use-guidelines) before you take real orders. If it applies to you, you have two options: upgrade to Vercel **Pro** (paid monthly), or I can help you move the same site to another host.

Also remember: free Supabase projects **pause after about a week with no visits**. Visit your site weekly, or upgrade Supabase when real customers arrive.

---

## Part 6: Make it yours

### 6.1 Log in to the dashboard
1. Open `https://YOUR-ADDRESS/admin` -> sign in with your email and strong password.
2. If you see "no access", Part 2 step 5 was not done, or the email was typed differently. Redo it.

### 6.2 Fill in your store (Dashboard menu)
1. **Settings**: brand name, **logo**, WhatsApp number (type `01036369264`), phone, email, address, social links. Save.
2. **Products**: open each product, **upload your photos**, add descriptions *only with text you approve*.
3. **Delivery**: type your delivery fee for each governorate. Switch off the ones you do not serve. Until a fee is entered, customers see "to be confirmed" (nothing is invented).
4. **Homepage**: edit the "About" text and other sections. **Testimonials**: add only real ones.
5. Open **Offers** if you want discount codes.

### 6.3 Set the final address
- Supabase -> **Authentication** -> **URL Configuration** -> **Site URL**: paste your Vercel address -> Save.
- Vercel -> your project -> **Settings** -> **Environment Variables** -> edit `NEXT_PUBLIC_SITE_URL` to the same address -> then **Deployments** -> the three dots on the latest -> **Redeploy**.

### 6.4 Connect your own domain (e.g. badr-store.com)
1. Buy the domain from any registrar (Namecheap, GoDaddy, etc.).
2. Vercel -> project -> **Settings** -> **Domains** -> **Add** -> type your domain.
3. Vercel shows the exact records to add (normally an **A** record for the main domain and a **CNAME** for `www`). Open your registrar's **DNS settings** and add exactly those.
4. Wait 5-60 minutes. Vercel turns on HTTPS (the padlock) automatically.
5. Update `NEXT_PUBLIC_SITE_URL` and Supabase **Site URL** to the new domain, then **Redeploy** (6.3).

---

## Part 7: Test on mobile phones (do this before announcing)

The design was built mobile-first and I tested the layout in a browser at phone and desktop widths. The live site still needs one real check on your own phone:

1. Open your site address on your phone. Check the text reads right-to-left and nothing is cut off at the sides.
2. Open the menu (top corner), open a product, choose a size, tap **Add to cart**.
3. Open the cart, change a quantity, press checkout.
4. Fill in name, phone, address, governorate and send. WhatsApp should open with the full order message to 01036369264. Check that every line is correct.
5. Open `/admin` on the phone, sign in, and check the new order appears. Change its status.
6. Delete your test order in the dashboard.

If anything looks wrong, send me a screenshot and the phone model.

---

## Part 8: Running the shop every day

- **New order:** you get it on WhatsApp, and it is saved in Dashboard -> Orders. Change its status: pending -> confirmed -> shipped -> delivered (or cancelled).
- **Change a price / add a size:** Products -> open the product -> edit -> Save. It is live immediately.
- **New product / category:** Products -> Add; Categories -> Add. No limit.
- **Hide a product:** use its on/off switch (it is hidden, not deleted).
- **Seasonal offer:** Offers -> Add (percent or fixed amount, optional code, dates).

---

## Troubleshooting

| What you see | Most likely reason | Fix |
|---|---|---|
| Vercel "Build Error" | Something in my code needs fixing | Send me the red text |
| Site opens but no products | `seed.sql` not run, or the two Supabase values are wrong | Re-run seed.sql; check the Vercel variable names are exactly as in Part 4, then **Redeploy** |
| Admin says "no access" | Admin step skipped or email mismatch | Redo Part 2 |
| Wrong password | Typo | Supabase -> Authentication -> Users -> your user -> reset password |
| Image will not upload | Not signed in as admin, or not finished Part 1.2 | Sign in again; re-run schema.sql (safe to re-run) |
| Changed a variable but nothing changed | Variables apply only after a new deploy | **Redeploy** |
| Site suddenly offline after a quiet week | Free Supabase project paused | Supabase dashboard -> **Restore project** |

## Security checklist before launch
- [ ] Public sign-up is OFF in Supabase.
- [ ] Strong, unique admin password.
- [ ] The `service_role` key was never copied anywhere.
- [ ] GitHub repository is **Private**.
- [ ] Test order deleted.
