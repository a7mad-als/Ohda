# عهدة: مراجعة الأمان (Security review)

Date: 2026-12-19 · Branch: `claude/identity-v2` · Scope: web app, Express API (Vercel function), Supabase SQL in `supabase/migrations/`.

Ohda runs payments in **test mode only**, and the test-key guards (`sk_test_` / Tap test keys) are unchanged. Nothing in this document has been applied to the Supabase project. The SQL below is a set of **recommendations** for the owner to review and apply.

---

## 1. What this branch changes (applied in code)

| Area | Change |
|---|---|
| HTTP headers (`vercel.json`, all routes) | `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (only `camera=(self)` for the QR scanner; the rest denied), `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security`. Long-cache `immutable` on `/assets/*`. |
| CSP | `default-src 'self'`; scripts `'self'` only; styles `'self' 'unsafe-inline'` + Google Fonts CSS; fonts `fonts.gstatic.com`; `connect-src` = self + `https://bypjxqhscdqufvkmdztg.supabase.co` + its `wss://`; `img-src` self, `data:`, `blob:`, and the Supabase project (for signed evidence URLs); `frame-src 'none'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action` self + Stripe/Tap checkout. Tap and Stripe are reached by full-page redirects, which CSP does not restrict. Verified in Chromium: **zero console errors or CSP violations** on all pages. |
| API CORS | `cors()` was open to every origin. It now allows only the request's own host, `https://ohdakw.vercel.app`, `APP_ORIGIN`, this deployment's `VERCEL_URL` / `VERCEL_BRANCH_URL` / production URL, and `localhost` outside production. A wildcard `*.vercel.app` is **deliberately not** allowed because anyone can register a look-alike Vercel project. Cross-site POSTs with a foreign `Origin` get `403`. |
| API limits | JSON body capped at 32 KB (urlencoded 16 KB). In-memory, per-IP fixed-window limiter: payments 20/min, arbiter 6/min, config 60/min. Note: on Vercel each warm instance has its own counter, so this limits bursts, not total volume. For hard limits add a Vercel Firewall rate-limit rule on `/api/tap/*`, `/api/stripe/*` and `/api/arbiter/*`. |
| API headers / errors | `x-powered-by` off; helmet-equivalent headers on every API response (`default-src 'none'` CSP, nosniff, DENY, CORP same-origin, `no-store`). JSON 404 for unknown `/api` routes. A final error handler returns a generic Arabic message and **never a stack trace**; malformed JSON gives `400`, oversized bodies give `413`. |
| Settlement authorization | **Fixed a privilege gap.** Before, any participant could `void` or `capture` in any allowed state, so a buyer could void the authorization while a dispute was open and pull the money back around the arbiter. New rule (`canSettle` in `routes/ohda-payment-auth.ts`): admin may settle any allowed state; nobody but the admin can settle a **disputed** deal; a buyer may capture or void (before a dispute); a seller may void (refund) and may capture only at a live handover (`funded`) or after the inspection deadline has passed. |
| Tap settlement bug | The client never sent `dealId` to `/api/tap/settlements`, so every Tap capture/void returned 401. Fixed in `lib/ohda-data.ts`. |
| PII in the browser | Deal pages fetched counterparties' profiles with `select=*`, which shipped the other party's **IBAN and phone** to the browser. The client now requests only `id, display_name, country, role, created_at` for counterparties. The admin payout view still loads full rows. The underlying RLS issue is H2 below. |
| Inputs | Existing routes already validated by hand or with zod (`@workspace/api-zod`). The new `/api/arbiter/recommend` route validates with a strict zod schema. |
| Dependencies | `pnpm audit` before: 2 critical, 9 high. pnpm overrides now pin patched `body-parser` (≥2.4.0, high, runtime), `qs` (≥6.16.1), `undici`, `cross-spawn`, `semver@6`, `fast-uri`, `postcss-selector-parser`; the `vite` catalog moved to ^7.3.8 (dev-server RCE). **Remaining: 1 high**, `zod` 3.x (memory exhaustion on oversized constrained collections). Moving to zod 4 is a breaking change across the workspace, so it is left for later. It is mitigated because the API rejects bodies over 32 KB before validation. |

---

## 2. Database review: findings and recommended SQL (NOT applied)

Every `SECURITY DEFINER` function sets `search_path = ''` and fully qualifies names, which is good. Execute on helpers is revoked from `public`/`anon`. RLS is enabled on every table, and `profiles.role` is not in the column-level update grant, which is also good.

### H1 (High): `funded` trusts a client-supplied payment reference
`ohda_api('funded', {provider, reference})` lets the buyer mark a deal **funded / money held** with any string as the reference. No server checks that the Tap/Stripe authorization exists or matches the amount. A buyer could show the seller «المبلغ محفوظ في العهدة» without paying.

Recommended fix: only the server (service role, after verifying with the provider) may mark a deal funded.
```sql
-- 1) record verified authorizations server-side only
create table if not exists private.verified_authorizations (
  provider text not null check (provider in ('tap','stripe')),
  reference text primary key,
  deal_id uuid not null references public.deals(id) on delete cascade,
  amount numeric(12,3) not null,
  verified_at timestamptz not null default now()
);
revoke all on private.verified_authorizations from public, anon, authenticated;
-- 2) in ohda_api 'funded' branch, add before the update:
--   if not exists (select 1 from private.verified_authorizations v
--                  where v.reference = v_reference and v.provider = v_provider
--                    and v.deal_id = (p_payload->>'deal_id')::uuid) then
--     raise exception 'لم يتم التحقق من الحجز لدى مزود الدفع.';
--   end if;
```
The API routes `GET /api/tap/authorizations/:id` and `GET /api/stripe/authorizations/:id` already verify with the provider. They would insert into `private.verified_authorizations` using a service-role key held only on the server (`SUPABASE_SERVICE_ROLE_KEY`, not set today).

### H2 (High): counterparties can read each other's IBAN and phone
Policy `ohda_profiles_read` (migration `20261116190000`) lets any user who shares a deal with someone `select` their **whole** profile row, including `iban` and `phone`. The client fix above stops the app from loading these fields, but any user can still query them directly with their own JWT.
```sql
-- Column-level read: everyone may read only public columns of rows RLS allows…
revoke select on public.profiles from authenticated;
grant select (id, display_name, country, role, created_at) on public.profiles to authenticated;
-- …and private columns only for yourself (or the admin) through a definer function.
create or replace function public.ohda_my_private_profile()
returns table (phone text, iban text) language sql stable security definer set search_path = '' as $$
  select p.phone, p.iban from public.profiles p where p.id = (select auth.uid());
$$;
revoke all on function public.ohda_my_private_profile() from public, anon;
grant execute on function public.ohda_my_private_profile() to authenticated;
-- Admin payout screen: add an equivalent admin-only function that checks private.is_ohda_admin().
```
App follow-up when applied: `getProfile()` must stop using `select=*` and call the RPC for phone/IBAN. This needs a small client change, which is why the SQL is not applied in this branch.

### M1 (Medium): invite codes can be brute-forced
Codes are 6 hex characters (16.7M values). `join` accepts any deal in `awaiting_acceptance`, and calls go straight to Supabase with no rate limit. With many open deals, a scripted guesser could join someone's deal as the counterparty.
Recommended: lengthen codes to 10+ characters from a 32-symbol alphabet (no schema change; edit the `create` branch), and/or require the full invite URL token for `join`. Also add a per-user attempt counter in the RPC.

### M2 (Medium): the buyer can void at the database level during `funded`
`ohda_api('void_payment')` lets either party mark the payment voided while the deal is `funded`. That is acceptable before handover, and the API now blocks provider voids during disputes, but the DB-side state and the provider state can drift if someone calls the RPC directly. Recommended: allow `void_payment` only from the server (service role) after the provider confirms, like H1.

### L1 (Low): public demo table accepts anonymous inserts
`public.ohda_demo_items` grants `insert` to `anon`. It is unused by the app and is a spam/storage vector.
```sql
revoke insert on public.ohda_demo_items from anon, authenticated;
drop policy if exists ohda_demo_items_anon_insert on public.ohda_demo_items;
```

### L2 (Low): trigger function is executable
`private.ohda_first_deal_free()` is `SECURITY DEFINER`. Trigger functions can't be called directly, but revoke anyway for hygiene:
```sql
revoke all on function private.ohda_first_deal_free() from public, anon, authenticated;
```

### Notes
- Storage: deal photos are in a private bucket. Read is limited to participants/admin, and upload is limited to `{uid}/{deal_id}/…` paths, which is good.
- `is_ohda_admin()` is `SECURITY DEFINER` with an empty search path and only reveals the caller's own role.
- Auth tokens live in `localStorage` (needed for the PWA). The strict CSP above (no inline or third-party scripts) is the main defence; keep it strict.

---

## 3. Operational checklist for the owner
1. Keep `STRIPE_SECRET_KEY` = `sk_test_…` and the Tap keys in test mode. The guards refuse anything else.
2. Supabase → Authentication → URL Configuration: add this branch's preview URL to Redirect URLs if you want email confirmation to return to the preview.
3. Optional: Vercel Firewall rate limit on `/api/*` (e.g. 60 req/min/IP).
4. Review and apply H1 and H2 before any real-money pilot.

---

## 4. إصلاحات قاعدة البيانات (٢٢ ديسمبر ٢٠٢٦): جاهزة ولم تُطبَّق بعد

الإصلاحات H1 وH2 وM1 وL1 وL2 صارت في ملف واحد: `supabase/migrations/20261222120000_ohda_security_fixes.sql`، ومعها تعديلات التطبيق في هذا الفرع. جُرّب الملف كاملًا على نسخة Postgres 16 محلية فوق كل الهجرات السابقة:

- دفع بمرجع مزيّف يُرفض: «لم يتم التحقق من الحجز لدى مزود الدفع».
- المشتري لا يقدر يسجّل التحقق بنفسه (permission denied)، والخادم يرفض أي مبلغ لا يطابق الصفقة.
- بعد تحقق الخادم من الحجز تصير الصفقة «funded» عادي.
- الطرف الثاني يقرأ الاسم والدور فقط؛ قراءة الآيبان أو الجوال تُرفض. كل مستخدم يقرأ آيبانه وجواله بنفسه، والمدير وحده يقرأ بيانات الصرف.
- أكواد الصفقات الجديدة ١٠ رموز (مثل `8VJYCGQHD7`)، والأكواد القديمة ذات الستة رموز تبقى شغالة.

**ترتيب التطبيق (مهم):**
1. في Vercel ← مشروع ohda ← Settings ← Environment Variables: أضف `SUPABASE_SERVICE_ROLE_KEY` (من Supabase ← Project Settings ← API ← service_role) لبيئتي Production وPreview. هذا المفتاح يبقى في الخادم فقط.
2. ادمج `claude/identity-v2` في `main` وانتظر ما يجهز النشر. التطبيق الجديد يشتغل مع قاعدة البيانات القديمة والجديدة.
3. في Supabase ← SQL Editor: الصق محتوى ملف الهجرة وشغّله مرة واحدة.
4. جرّب صفقة تجريبية بحسابين: إنشاء ← انضمام ← دفع تجريبي ← تسليم.

بدون الخطوة ١، بعد الخطوة ٣ يرفض النظام ربط أي دفع بالصفقة (وهذا مقصود: لا «مبلغ محفوظ» بدون تحقق).

**باقي:** M2 (إلغاء الحجز من قاعدة البيانات مباشرة) وترقية zod إلى الإصدار ٤.
