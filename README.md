# FlightHours · ATC — Study Timer & Flight Log

A personal AAI ATC study timer, daily report system, and analytics tracker hosted on **GitHub Pages** and backed directly by **Supabase PostgreSQL + Supabase Auth** (zero IndexedDB or `localStorage` data storage).

## 1. Supabase Setup (Free Tier)

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase Dashboard and execute [`supabase/schema.sql`](supabase/schema.sql).
   - Creates `subjects`, `study_sessions`, `active_timers`, `daily_reports`, `user_settings`, and `achievement_unlocks`.
   - Enables **Row Level Security (RLS)** on all 6 tables so each authenticated user can only read/write their own rows.
3. In **Authentication → Providers**, keep **Email** enabled.
   - *(Optional)* Under **Authentication → URL Configuration**, add your GitHub Pages URL (e.g. `https://<username>.github.io/<repo>/`) to **Site URL** and **Redirect URLs**.
4. In **Project Settings → API**, copy:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **Publishable / anon key** (`VITE_SUPABASE_ANON_KEY`)
   - **Never** use or expose the `service_role` key in frontend code.

## 2. Local Development

```bash
cp .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env
npm install
npm test
npm run dev
```

## 3. GitHub Pages Deployment

1. Push this repository to GitHub (branch `main`).
2. In your GitHub repo: **Settings → Pages → Source**, select **GitHub Actions**.
3. In **Settings → Secrets and variables → Actions**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Push to `main` (or trigger **Actions → Deploy FlightHours ATC to GitHub Pages** manually).
# atc-flight-hours
