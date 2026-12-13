# Feature Specification: Client feedback round (13 Dec 2026)

**Feature Branch**: `main` (direct)
**Created**: 2026-12-13
**Status**: Implemented
**Input**: Client screenshots and Teams chat: bigger mug-style logo, bigger "Shop now" button, drop the "Live YouTube stream" line, explain/remove the serif "Little Chick Nest" header text, no forced sign-up to watch, logo always goes to the main home page, a Kids Corner chick gallery, remove the owner's personal details.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Watch without giving any data (Priority: P1)

A visitor opens Live cam and the free multi-camera stream plays straight away. No account, no email, no Google prompt.

**Why this priority**: The client said: "I do not want to push somebody to give me his email or any data."

**Independent Test**: In a private window open `/live-cam/`: the player loads; nothing asks to sign up. The Premium cameras stay locked (the database returns no YouTube id for them).

**Acceptance Scenarios**:

1. **Given** a logged-out visitor, **When** they open Live cam, **Then** the free stream plays and the page says "No sign-up needed".
2. **Given** an old link `membership-checkout/?pmpro_level=1`, **When** it is opened logged out, **Then** it goes straight to Live cam (no login page).
3. **Given** a logged-out visitor, **When** the database is asked for cameras, **Then** premium cameras come back `locked` with no `youtube_id`/`embed_html`.

### User Story 2 - Owner privacy (Priority: P1)

The owner's phone number and home address appear nowhere on the website.

**Independent Test**: Search every built page for the phone number and the street address: none found. The footer and Contact page show only the email.

### User Story 3 - Brand: bigger mug logo, logo goes home (Priority: P2)

The logo is the mug version (bold yellow letters, chick, green nest), shown bigger in the sidebar, the phone top bar and the footer. Clicking the logo always opens the main home page: on the website and in the shop (the shop's "Shop" word still opens the shop home).

**Acceptance Scenarios**:

1. **Given** any website page, **When** the logo is clicked, **Then** the home page opens.
2. **Given** any shop page, **When** the logo (header, phone menu or footer) is clicked, **Then** littlechicknest.com opens.

### User Story 4 - Clearer pages (Priority: P2)

- The serif "Little Chick Nest" text next to the top menu is removed (the logo already says it).
- The plans page no longer says "Live YouTube stream"; the free plan says "No sign-up needed".
- The hero "Shop now" button is bigger.

### User Story 5 - Kids Corner chick gallery (Priority: P3)

The admin adds chick pictures in **Website admin → Kids corner gallery**; they show on Kids Corner as a grid and open full screen when tapped. With no pictures yet, the page says the gallery is coming soon.

### Edge Cases

- Admin camera rows still set to the old "free accounts" level are treated as open to everyone.
- Gallery rows must use an `https://` picture address; captions are limited to 200 characters.
- Only admins can add, change or delete gallery pictures (row level security); visitors can only read shown ones.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: `web_cams()` MUST return the stream for `public` and legacy `free` cameras to everyone, and for `premium` only to Premium members or admins.
- **FR-002**: The site MUST NOT ask for an account to watch the free stream.
- **FR-003**: The phone number and address MUST be removed from the footer, the Contact page and the admin content list.
- **FR-004**: The logo MUST link to the home page everywhere; in the shop it MUST link to the main website.
- **FR-005**: `web_gallery` MUST be readable by everyone (shown rows only) and writable only by admins.

### Key Entities

- **web_gallery**: `image_url`, `caption`, `sort`, `published`, `created_at`.

## Success Criteria _(mandatory)_

- **SC-001**: A logged-out visitor gets a playing stream on Live cam.
- **SC-002**: 0 occurrences of the phone number or street address in the built site.
- **SC-003**: Anonymous and non-admin inserts into `web_gallery` are refused by the database.

## Assumptions

- "Remove my details" means the phone number and home address. The business email (littlechicknest@gmail.com) stays so people can still get in touch.
- The real domain littlechicknest.com still runs WordPress; these changes go live on the GitHub preview (littlechicknest.github.io/main/) and carry over at the domain switch.
