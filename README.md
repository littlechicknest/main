# Little Chick Nest website

Static copy of littlechicknest.com (was WordPress/Elementor) + Supabase for content, members and Stripe subscriptions.
Admin panel: separate repo `main-admin`. The shop is a different project and is not touched here.

- `src/pages/*.html` – the pages (generated from WordPress by `tools/import-wp.mjs`, then edited by hand/tools)
- `src/js` – the small scripts that replace Elementor/PMPro (menus, sliders, login, cameras, account)
- `supabase/migrations` – new `web_*` tables (website only). `supabase/functions/web-*` – Stripe functions.
- `npm run build` → `dist/` (BASE=/ for the real domain)
- Moving to littlechicknest.com: build with `BASE=/` (in GitHub: repository variable `SITE_BASE` = `/`). The shop stays at `/shop/`, the admin goes to `/panel-admin/`.
- The home card and maintenance mode are the `setting.home_card` and `setting.maintenance` rows of `web_content`, edited in the admin. Maintenance covers this website only, not the shop.

Pipeline when re-importing from WordPress: capture -> `node tools/import-wp.mjs` -> `tools/shell.mjs` -> `tools/tag.mjs` -> `tools/seed.mjs` -> `tools/prune.mjs` -> build.
