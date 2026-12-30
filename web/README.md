# CasaMatch frontend

A small phone-first web app for a housing-ops member: sign in with the
instance's Keycloak login, swipe through the offers in your feed, open a
listing, favourite it or request a viewing, and see your profile digest.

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

## How it connects

`src/source/ApiSource.ts` implements `HomeSource`:

- `deck()` checks `/me/feed`, calls `/me/feed/fill` when empty, then reads the
  `to-evaluate` queue and `/me/offers/:id` for the card details.
- Pass, like and favourite post `rejected`/`favorited` interactions; opening a
  listing can post `viewing-requested`.
- A missing profile shows a small setup form that calls `POST /me/profile`.
- `/me/digest` powers the profile tab; sign-out posts to `/auth/logout`.

Partner, matches and chat are not in the housing-ops model yet, so those demo
screens are not part of this frontend.

## Known limits

- Feed cards are the first page of the `to-evaluate` feed (20 homes); new
  offers appear after a scan.
- English only.
- Not tried on Safari, on Firefox or on real phones.
