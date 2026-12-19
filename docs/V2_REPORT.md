# عهدة v2: تقرير الفرع `claude/identity-v2`

Date: 2026-12-19 · Branch: `claude/identity-v2` (not merged) · Production `ohdakw.vercel.app` is **untouched**.

**Preview (always the latest commit of this branch):** https://ohda-git-claude-identity-v2-a7-q8.vercel.app
(If Vercel asks you to log in, that is Vercel deployment protection on previews. Open it while signed in to Vercel, or share it from the Vercel dashboard.)

## 1. What changed

### Visual identity: «ختم العهدة» (the custody seal)
- **Palette:** ink `#0C1714`, ink2 `#16241F`, paper `#F2ECDF`, paper2 `#E7DFCD`, brass `#C9A15A` (always with dark text), emerald `#2E7D62` for "money held" and success, soft text `#C3CEC7` on dark and `#4A524D` on light, lines `#CFC5B0` / `#2C3D37`. For AA contrast on paper, text uses darker variants: emerald `#22654F` and brass `#6B4F1D`. Raised surfaces such as cards and inputs use a lighter paper (`#F8F4EA`/`#FCFAF5`) so they stand out from the paper ground, and paper2 is the quiet fill colour.
- **Fonts:** Noto Kufi Arabic 600–700 for headings, Readex Pro 300–600 for body (Google Fonts with preconnect and `display=swap`). Cairo, Tajawal and IBM Plex are removed.
- **Logo:** an SVG seal component (`components/seal-mark.tsx`) built to the exact geometry: outer ring r270, tick ring r246 with dasharray `2 13.45`, seller/buyer circles at cx 220/340 r110, and the brass lens = «العهدة». Strokes thicken automatically at icon sizes. It is used in the header wordmark, home hero, auth panel, admin rail, the held-money badge and the 404 page. Also new: `favicon.svg`, and `icon-192`, `icon-512`, `icon-maskable-512` (seal kept inside the 80% safe zone) and `apple-touch-icon` regenerated from the geometry by `scripts/brand/generate-icons.cjs`. The manifest `theme_color` and `background_color` are ink.
- **Motion:** on the home hero the seal turns into place and the lens appears; the «المبلغ محفوظ في العهدة» badge has a slow emerald pulse; stepper and tab state changes are smooth. All of it is disabled under `prefers-reduced-motion`.
- **Layout fixes:** a full-bleed ink hero, active states on the top and bottom nav (brass underline), the home tab bar constrained to the content width, balanced headline wrapping, and a minimum text size of 11px. Fixed: step numbers mixed Arabic and Latin digits ("٠2" is now "٠٢"); the 404 page was English and unstyled and is now Arabic and on-brand. About 1,600 lines of dead legacy CSS were deleted.

### Security (details in `docs/SECURITY.md`)
- CSP and security headers on every route; zero CSP violations or console errors in Chromium.
- API: CORS allowlist (no wildcard), cross-site write block, 32 KB body cap, per-IP rate limits (payments, arbiter, config), helmet-equivalent headers, JSON 404, and an error handler that never returns stack traces.
- **Fixed:** a buyer could void the payment authorization during an open dispute, and a seller could capture before the inspection window ended. New role rule: `canSettle`.
- **Fixed:** Tap capture/void always failed with 401 because `dealId` was never sent.
- **Fixed:** deal pages loaded the other party's IBAN and phone into the browser.
- **Fixed (would have crashed the API):** the build externalized `@opentelemetry/*`, which the Anthropic SDK needs at load time.
- `pnpm audit`: 2 critical and 9 high before; 1 high after (zod 3, mitigated by the body cap). Runtime `body-parser` and `qs` are patched.
- SQL review, **not applied**: H1 `funded` trusts a client-supplied payment reference; H2 counterparties can read each other's IBAN and phone through RLS; M1 invite codes are brute-forceable. Recommended SQL is in the doc.

### المحكّم: the arbiter (details in `docs/ARBITER.md`)
- Three kinds: **قواعد** (rule engine), **ذكاء اصطناعي** (Claude Opus 5.5, structured JSON) and **محكّم بشري**. The admin dispute card shows which one produced the recommendation.
- `POST /api/arbiter/recommend`: admin-only, loads data server-side, names parties by role only and redacts PII. It uses AI only if `ANTHROPIC_API_KEY` is set and otherwise returns the rules recommendation. It never moves money; approval is a human button labelled «اعتماد التوصية (قرار بشري)».
- Also fixed: approving a recommendation previously saved an empty note because of stale React state.

## 2. Verification

| Check | Result |
|---|---|
| `pnpm run typecheck` | ✅ passes (all packages) |
| `pnpm run build:vercel` | ✅ passes |
| `pnpm install --frozen-lockfile` | ✅ lockfile consistent |
| Playwright, local production build served with the same headers as `vercel.json`: `/`, `/login`, `/signup`, `/deals/new`, `/deals`, `/profile`, `/admin`, `/j/ABC123` (QR join route), unknown route (404) at **375px and 1280px** | ✅ 18/18 pages: 0 console errors, 0 CSP violations, 0 horizontal overflow |
| PWA: manifest served as `application/manifest+json`, theme `#0C1714`, all 3 icons return 200, service worker registers (cache bumped to `ohda-v2`) | ✅ |
| API: bad body 400, missing or invalid token 401, foreign Origin POST 403, unknown route JSON 404, malformed JSON 400 with no stack, rate limit 429 after 6 arbiter calls/min | ✅ |
| Arbiter AI path: request shape (model, beta header, fallbacks, effort, JSON schema) and parsing checked against a local mock of the API | ✅ (no real key in this environment) |
| Vercel preview: builds READY; `/api/supabase/config` on the preview returns 200 with all hardened headers | ✅ see §5 |

Screenshots (in `docs/v2-screenshots/`): `375_.png` / `1280_.png` (home), `375_login.png`, `1280_deals_new.png`, `375_j_ABC123.png` (invite/QR join), `375_nope.png` (404), `1280_admin.png`, `375_components.png` / `1280_components.png` (held-money badge, stepper and arbiter panel rendered with real CSS), `app-icon-maskable.png`.

## 3. Still open / not verified
- **Two-user deal flow (create → join → pay → handover → dispute) was not run end to end.** It needs two confirmed Supabase accounts, and email confirmation blocks creating them from here. I also chose not to create test users in your live Supabase project. The deal-detail and admin screens were therefore checked by rendering their real markup and CSS, not with live data.
- Live AI recommendation: set `ANTHROPIC_API_KEY` in Vercel (Preview) to try it. Without it the panel shows «قواعد» and says AI is not enabled.
- The DB findings H1, H2 and M1 need SQL changes plus a small client change. Not applied: I have no access to the database, and the brief says not to change the schema.
- The rate limiter is per serverless instance. Add a Vercel Firewall rule for hard limits.
- Email confirmation links return to whatever URL Supabase allows. To sign up on the preview, add the preview domain under Supabase → Authentication → Redirect URLs.

## 4. Promote to production (only if you choose to)
1. Open the preview above on your phone and check the home page, login, and one existing deal.
2. On GitHub, open a pull request from `claude/identity-v2` into `main` and press **Merge** (or locally: `git checkout main && git merge claude/identity-v2 && git push`).
3. Vercel builds `main` and updates `ohdakw.vercel.app` automatically. To roll back, use Vercel → Deployments → the previous production deployment → **Promote to Production** (Instant Rollback).

## 5. Preview status (checked 2026-12-19 00:25 UTC)
- Deployment `dpl_DFQr2WLoZe3pEQqw9axBz4e8haYA` (commit `039a13f`) is **READY**. Branch alias: https://ohda-git-claude-identity-v2-a7-q8.vercel.app (also https://ohda-7jy443afi-a7-q8.vercel.app).
- Checked through Vercel (the preview is behind Vercel deployment protection):
  - `/deals/new`: 200, new fonts, theme `#0C1714`, full CSP and security headers present.
  - `/manifest.webmanifest`: 200, `application/manifest+json`.
  - `/icon-maskable-512.png`: 200.
  - `/api/healthz`: 200 with hardened API headers. This confirms the bundled API, including the Anthropic SDK, loads on Vercel.
  - `/api/arbiter/*`: JSON 404 for unknown routes, with the arbiter rate limiter active.
- Earlier branch previews (identity-only and security-only) also built READY.
- This report commit triggers one more preview build with the same code plus docs.
