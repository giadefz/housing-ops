# Findings about the TypeScript engine

Seen on `multi-tenancy` (`98a4187`) while porting the reads. Every one is reproduced from the
command line, with invented homes and nothing else in the workspace:

```sh
npm ci && npm run build
node rust/harness/findings.mjs --ts-main dist/adapters/primary/cli/main.js --work /tmp/findings
```

Each line says `seen` or `not seen`, so the same command shows which ones a later version still
has. Nothing here is fixed or worked around in the Rust program: it reads what the engine wrote.
The seven small fixes in pull request 1 are not repeated. Number 7 is a race, tried up to eight
times: `not seen` there proves nothing.

## Homes that never reach the feed

1. **One failing provider keeps the others' offers out of the feed.** `scan` stores and pools each
   record as it arrives, but builds the feed only when every provider has finished
   (`scan.service.ts:68-73`). If the second provider fails, the offers of the first are saved and
   pooled and not in the feed. The next scan finds them unchanged and skips them (`:199-200`).
   Until the listing changes, only `feed fill` brings them in.
2. **After a `feed fill`, those offers do not come back.** The bookmark only moves towards older
   entries (`pool.ts:78-82`, `feed.service.ts:99-100`). An offer that enters the pool later and
   misses the feed as in 1 is newer than the bookmark, so no fill reads it. `feed empty` followed by
   `feed fill` recovers it; reactions are kept.
3. **One number out of range stops `feed fill` for everybody.** `1e999` in `extra.floor`,
   `extra.yearBuilt` or `extra.floorsTotal` is read as infinity and stored (`listing.ts:122-128`).
   Reading that dwelling then fails: `feed fill` stops with `corrupt dwellings record` every time, and
   each later scan puts the record in `dead_letter`.
4. **A wider profile does not bring back offers already discarded.** With the budget raised from 1500
   to 3000, a home at 2000 is not judged again by `scan` or `feed fill` (`scan.service.ts:197-208`).
   `docs/design/offer.md` says a later scan re-evaluates it.

## Smaller ones

5. **A description cut in the middle of an emoji changes at every scan.** SQLite stores U+FFFD, the
   record still has the lone surrogate, so each scan writes a version and emits `offer.updated`
   (`scan.service.ts:391`).
6. **An offer that rises above the budget stays in the feed, and no event says so.** The new version
   is stored and the queue shows the new price, but the scan stops before the feed
   (`scan.service.ts:171`) and never sends `offer.updated`. `docs/design/publishers.md` ties that
   event to every new version.
7. **Two scans at the same time put valid records in `dead_letter`** with `UNIQUE constraint failed`
   (`scan.service.ts:139-182`). No offer is lost: the other scan stores it.
8. **`timeoutMs` above 2147483647 stops the provider at once** (`process-adapter.ts:113`): a timer
   cannot be longer than that.
9. **The address key keeps only unaccented Latin letters and digits** (`pack.ts:32`):
   `Οδός Αθηνάς 5` and `Οδός Ερμού 5` both get the key `5` and become one dwelling. Unlikely with
   Irish addresses; it matters if the function is reused for another country.
10. **`housing-ops constructor` prints two JSON documents** (`cli/run.ts:55`): the command table is a
    plain object, so inherited names are found too.
