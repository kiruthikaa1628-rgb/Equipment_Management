# Equipment Management — K.S.R. College of Engineering (KSRCE)

**Classroom Equipment Request System** for K.S.R. College of Engineering, Tiruchengode, Tamil Nadu.
Built with **React + Vite + TypeScript + Tailwind CSS** and **Supabase** (Postgres, Auth, RLS, PL/pgSQL RPCs, and a sign-up trigger).

Booking dates are stored as `DATE` values in India Standard Time (`Asia/Kolkata`, UTC+05:30), and timestamps are stored as `timestamptz`.

## Setup Steps

1. **Supabase Email Auth:** Go to **Authentication → Providers → Email**, enable Email, and turn on **Confirm email**.
2. **URL Configuration:** Go to **Authentication → URL Configuration**:
   - Set **Site URL** to your production URL (or `http://localhost:5173` locally).
   - Add **Redirect URLs** for `http://localhost:5173/**` and `https://YOUR_PRODUCTION_DOMAIN/**`.
3. **Run SQL:** In the Supabase **SQL Editor**, run `supabase/migrations/0003_booking_and_fines.sql` in one go, then run `supabase/seed.sql`.
4. **Create Department Admin Accounts (after running the migration & seed):**
   - Go to **Authentication → Users → Add user** with **Auto Confirm User** turned **ON**.
   - Create accounts for `cse.dept@college.edu`, `iot.dept@college.edu`, `aiml.dept@college.edu`, `ece.dept@college.edu`, `civil.dept@college.edu`, and `admin.dept@college.edu` (or replace with real department emails in `department_accounts` first, lowercase only).
5. **Local `.env.local`:** Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable/anon key only — never `service_role`).
6. **Install & Run:**
   ```bash
   npm install
   npm run dev
   ```
7. **Deploy:** Deploy to Vercel or Netlify with the same two environment variables, and add your deployed URL to Supabase Redirect URLs.

## Manual Test Checklist

- [ ] **Student sign-up:** department dropdown does NOT include `Administrative Office` or `General Administration`.
- [ ] **Staff sign-up:** department dropdown includes all 29 active departments, including `Administrative Office` and `General Administration`.
- [ ] **Visibility:** students cannot see admin-office equipment in the catalog; staff can.
- [ ] **Catalog:** shows total quantity, available now, owning department (name + code), and `Next available` date when 0 are free today.
- [ ] **Capacity test:** `CSE-PRJ-01` has 6 units. Request 4 for 3 days from a date. Request 3 more for overlapping days → expect `"Only 2 unit(s) are free from ... to ..."`. Request 2 more → succeeds.
- [ ] **Due-date boundary:** a booking ending on day `D` frees the item on day `D`; a new booking starting on `D` succeeds.
- [ ] **Workflow:** approve, reject (reason `< 5` chars fails; `>= 5` chars succeeds), issue (blocked before start date), return (`Good`, `Damaged` with fine, `Late` with automatic late fee).
- [ ] **Overdue lock:** an overdue `issued` item stays blocked for new bookings until returned.
- [ ] **Fines:** user with an unpaid fine cannot send a new request. After **Mark paid** with a receipt reference, the user can request again.
- [ ] **Department isolation:** a department cannot approve or issue another department's request, and cannot request its own items.
- [ ] **Inventory protection:** department admin cannot reduce `total_quantity` below committed bookings.
- [ ] **Next-available suggestion:** clicking `"Next available date..."` fills a valid start date.
- [ ] **Pagination & search:** catalog with `60` seeded items paginates (`12` per page + `Load more`) and searches by name/code.
- [ ] **Responsive layout:** verified at **375px**, **768px**, and **1280px** widths with no horizontal scrolling.
