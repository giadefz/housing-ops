# CasaMatch

A demo: two people swipe homes and match when both like the same one. It is built for
a phone. The homes and the partner, Sofia, are made up, and everything runs and is
saved in the browser. There is no server.

## Commands

Run them in `web/`. Node 20.19 or later, or 22.12 or later.

```sh
npm install
npm run dev          # local server
npm test             # checks (*.check.ts)
npm run typecheck
npm run format:check
npm run build        # into dist/, fails if the first load is over 60 KB gzipped
npm run preview      # serves the build
```

## Another source of homes

The screens only know `HomeSource`, in `src/source/HomeSource.ts`. The demo
implements it in `src/source/demo/DemoSource.ts`.

To use real data, write another class that implements the interface and pass it to
`App` in `src/main.tsx`. Every write receives a key: the same key twice must have no
second effect. Call the `subscribe` listeners when something changes that the app did
not do itself. Leave out `onReset`, which is for the demo only.

## Known limits

- No server: nothing is shared between devices.
- One partner, and a simulated one.
- English only.
- Text does not follow the font size chosen in the phone's settings.
- Not tried on Safari, on Firefox or on real phones.
