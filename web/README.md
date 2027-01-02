# CasaMatch frontend

A small phone-first web app for a housing-ops member: sign in with the
instance's Keycloak login, swipe through the offers in your feed, open a
listing, favourite it or request a viewing, see the homes you and somebody else
both like, and see your profile digest.

It talks to the housing-ops HTTP API on the same origin (BFF session cookie).
The backend serves the built files at `/` when `web/dist` is present.

## Commands

Run them in `web/`. Node 20.19 or later, or 22.12 or later.

```sh
npm install
npm run dev          # local server, proxies /auth /me /admin /health /version
npm test             # checks (*.check.ts)
npm run typecheck
npm run format:check
npm run build        # into dist/, fails if the first load is over 60 KB gzipped
npm run preview      # serves the build
```

Point `VITE_API_TARGET` at the backend for `npm run dev` (default
`http://127.0.0.1:3000`). For a real login, the backend's
`HOUSING_OPS_PUBLIC_URL` and Keycloak redirect URI must include the dev origin;
the compose setup serves the built app on `http://localhost:3000`.

## Where things are

`src/App.tsx` puts together the state (`src/state/`) and the screens
(`src/screens/`). Shared pieces are in `src/ui/`, pure functions in `src/model/`,
the API in `src/source/`. Read `skills/write-frontend/` before changing any of it.

## How it connects

`src/source/ApiSource.ts` implements `HomeSource`:

- `deck()` checks `/me/feed`, calls `/me/feed/fill` when it runs low, then reads the
  queue: `to-evaluate` first, then the offers an agent shortlisted, held or
  screened that still wait for your own answer. `/me/offers/:id` gives the card
  details.
- Pass posts a `rejected` interaction and a `reject` triage; like and favourite
  post `favorited` and `screened`; undo posts `viewed` and `hold`. The triage is
  what lets the feed take new homes in. An offer an agent has already judged
  keeps its judgment: only the interaction is posted.
- `matches()` reads `/me/matches` every 15 seconds and when the app comes back
  to the front. On a backend without that route the list stays empty.
- A missing profile shows a small setup form that calls `POST /me/profile`.
- "Your place" is saved with `PUT /me/profile`, at the path `place`.
- The Likes tab calls `liked()` and shows every home with a current liked
  decision (from `/me/digest`), fetching each card via `/me/offers/:id`.
- The Profile tab and the empty Explore screen have a **Scan for new homes**
  button that calls `POST /admin/scan` (admin members only), shows the scan
  counts, and refreshes the deck.
- `/me/digest` powers the profile tab and the Likes tab (liked homes with their
  details); sign-out posts to `/auth/logout`.

- The instance can add buttons to an open home: `/me/ui-extensions` lists them, with
  their words and the request each one sends (`src/ui/OfferActions.tsx`). Nothing
  about a single button is written in the app, and without that route none is shown.

There is no chat: housing-ops has no messages.

## On screen

- On a phone the photo of the home to vote takes all the height that its words and
  the votes leave free: a tap on either half of it turns the photos; a tap on the
  words, or a swipe up, scrolls the card itself down to the details of
  the home. Right is a like, left a pass; favourite has its button.
  On a computer everything about the home is beside its photo, a click on a side of
  the photo turns it and one in the middle zooms it (`wide.css`).
- The Eircode of a home, when the listing has one, is a button that copies it
  (`src/model/eircode.ts`).
- The price per m² has a red arrow up or a green arrow down when it is more than 10%
  away from the usual one of its area, which the details show too. The backend
  works it out (`src/core/domain/area-price.ts`).
- An open home shows every fact the API has: price moves, the checks against the
  profile and the agent's notes too (`src/ui/HomeDetails.tsx`). A photo
  goes full screen, with pinch, wheel, double tap or buttons to zoom
  (`src/ui/PhotoViewer.tsx`, its arithmetic in `src/ui/zoom.ts`).
- The small map of an open home is made of the pictures of openstreetmap.org
  (`src/ui/MiniMap.tsx`), which therefore learns where that home is.
  Each piece is asked for once a month at most, then read from the browser
  (`src/ui/savedTiles.ts`).
- "Your place", in the profile, is one point of yours (work, a station), found by
  its address or on the map and kept in your housing-ops profile. Every home then
  says how far it is in a straight line and how long the way takes by bike
  (`src/ui/useTrip.ts`). The address goes to nominatim.openstreetmap.org, and the
  two ends of the way to routing.openstreetmap.de; if that one does not answer,
  only the distance is shown.
- The app can be installed (`public/manifest.webmanifest`), from the profile or
  the browser's menu. `public/sw.js` keeps no copy of the app: it is there for
  the notifications.
- The theme follows the system; the profile can keep it light or black, on that
  device. Every colour has its two values in one place, `light-dark(…)` in the
  CSS. What sits on a photo, and the night of a match, is the same in both.
- Notifications have a switch in the profile, one for each device. The backend
  looks for new homes and matches every minute and sends them through the
  browser's push service, even with the app closed
  (`src/adapters/primary/http/push.ts`). Keys and devices are in
  `data/push.json` of the workspace. Both need HTTPS, or localhost; an iPhone
  also needs the app on the home screen first.
- Votes and matches move, sound and buzz (`src/fx/`). The sounds are made in the
  browser, with no files, and have a switch in the profile. Nothing moves for who
  asks for reduced motion.

## Known limits

- The Likes tab reads every current favourite from `/me/digest`.
- The deck shows 20 homes at a time; new offers appear after a scan (or trigger one from the app if you are an admin).
- After a reload, a home whose vote was taken back waits behind the new ones.
- Which matches were already celebrated is remembered per browser.
- Daft listings are stored without a description and with photos of 720 by 480:
  a close zoom is soft.
- English only.
- Not tried on Safari, on Firefox or on real phones.
