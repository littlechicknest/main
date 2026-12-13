# Implementation Plan: Client feedback round (13 Dec 2026)

**Spec**: [spec.md](./spec.md)

## Technical Context

- **Website** (`littlechicknest/main`): static pages built by `tools/build.mjs`. The header and footer come from `tools/chrome.mjs`; scripts live in `src/js` (esbuild bundle) and styles in `src/css`. Deployed to GitHub Pages by `.github/workflows/pages.yml`.
- **Website admin** (`littlechicknest/main-admin`): a single `src/app.js` with hash routes. It uses the publishable Supabase key and admin RLS.
- **Shop** (`littlechicknest/littlechicknest`): Vite + React. Its header logo is in `src/components/Layout.tsx`.
- **Database**: Supabase project `groyltayfbxzsalzvsai` (shared with the shop). Migration `supabase/migrations/20261213000000_web_free_cam_and_gallery.sql`.

## Design

| Request | Change |
| --- | --- |
| Bigger mug logo | New asset `public/a/logo-mug.webp` (client's PNG, trimmed, 640×520). Sidebar 150px tall (110px in the phone menu), phone top bar 54px, footer 110px. |
| Serif header name | Removed `.hdr-name` from the header template and its CSS. |
| Shop now button | `[data-k="home.link.82dd5f8f"]`: 19px text, 18×44px padding, 60px min height. |
| "Live YouTube stream" | Membership text becomes "No sign-up needed"; the admin content manifest is updated to match. |
| No forced sign-up | DB: `free` cameras → `public`, and `web_cams()` treats `free` as public. Site: the login gate is removed from `livePage`; `pmpro_level=1` goes to Live cam without login; "Join free" becomes "Watch free" → Live cam. Admin: camera access is "Everyone (no sign-up)" or "Premium only". |
| Logo → home | The site already links the logo to the home page (the footer logo now does too). Shop: the header, phone-menu and footer logos link to `MAIN_SITE`, and "Shop" links to the shop home. |
| Kids Corner gallery | `web_gallery` table + RLS; `kidsGallery()` in `src/js/flock.js` reuses the existing lightbox; admin route `#/gallery` with multi-upload to the `web-media` bucket. |
| Remove details | Phone + address boxes cut from `contact-new.html` (by parse5 source offsets, rest of the file untouched), the footer contact shows only the email, and the manifest entries are removed. |

## Security

- The camera links are still only sent by the database to people allowed to see them (Premium stays server-enforced).
- `web_gallery`: `anon` has SELECT only; `authenticated` writes pass RLS only when `private.is_admin()`. There is a CHECK for an https URL and the caption length.
- No secrets are added to either repo. The publishable key is already public by design.
