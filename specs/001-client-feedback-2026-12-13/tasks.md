# Tasks: Client feedback round (13 Dec 2026)

## Phase 1: Foundational

- [x] T001 Migration `20261213000000_web_free_cam_and_gallery.sql`: free cams become public, `web_cams()` updated, `web_gallery` + RLS (applied to Supabase)

## Phase 2: US1 Watch without data (P1)

- [x] T002 [US1] `src/js/pages.js` livePage: no login gate, free stream for everyone
- [x] T003 [US1] `src/js/pages.js` checkoutPage: `pmpro_level=1` → Live cam without login
- [x] T004 [P] [US1] Sidebar "Join free" → "Watch free" (`tools/chrome.mjs`), membership button (`src/js/extras.js`)
- [x] T005 [P] [US1] Admin camera access options (`lcn-admin/src/app.js`)

## Phase 3: US2 Owner privacy (P1)

- [x] T006 [US2] Remove phone + address: footer (`tools/chrome.mjs`), Contact page, both content manifests

## Phase 4: US3 Logo (P2)

- [x] T007 [US3] `public/a/logo-mug.webp` + bigger sizes in `src/css/chrome.css`; footer logo links home
- [x] T008 [US3] Shop `src/components/Layout.tsx`: all logos → main website

## Phase 5: US4 Clearer pages (P2)

- [x] T009 [P] [US4] Remove serif header name
- [x] T010 [P] [US4] "Live YouTube stream" → "No sign-up needed"
- [x] T011 [P] [US4] Bigger hero "Shop now"

## Phase 6: US5 Kids Corner gallery (P3)

- [x] T012 [US5] `kidsGallery()` in `src/js/flock.js` + styles in `src/css/flock.css`
- [x] T013 [US5] Admin route `#/gallery` (upload, caption, order, show/hide, delete)

## Phase 7: Verification

- [x] T014 Local build + screenshots (desktop + phone): home, live cam (logged out), contact, kids corner (with test photos + lightbox, then test rows deleted)
- [x] T015 DB checks: anon sees free cam unlocked and premium locked; anon insert into `web_gallery` denied; non-admin insert denied by RLS
- [x] T016 Shop: build, 41 tests, lint (only existing warnings); logo href checked in preview
- [x] T017 Admin: build + mocked admin session test of the gallery and cameras pages
- [x] T018 After deploy: re-check the live GitHub Pages sites

## Phase 8: Follow-up (same day)

- [x] T019 Premium cams: switching camera no longer scrolls the page (PC + phone); phone list is a 2-column grid under the video
- [x] T020 "Small video in the corner" on phones: reproduced only in Chrome's phone emulation (out-of-process YouTube frame gets the wrong pixel scale); the same page fills the player with process isolation off, as on a real phone
- [x] T021 Side menu: redrawn hen icon, new chick + info icons, sharper shop mug picture
- [x] T022 Crawl of all 36 pages at 1440px and 390px: no JS errors, failed requests, broken links or sideways scrolling
- [x] T023 Supabase advisors: one read policy per role on web_hens/web_chicks/web_stories/web_gallery (migration 20261213010000), access re-tested as visitor, user and admin
- [x] T024 Website edge functions refuse anonymous calls (401/403, webhook 400 bad signature)
