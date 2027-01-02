# Offer, statuses, analyses, interactions

Co-located: the canonical records, their lifecycle, and everything attached to
them. Storage tables mirror this file (`storage.md`).

## Dwelling and Offer

Two related records. A **dwelling** is the physical place; an **offer** is one
market sighting of it. The same dwelling on two portals is two offers and one
dwelling; the same dwelling relisted later is a new offer on the known
dwelling.

- **Dwelling** — identity is the normalized address key. Universal facts:
  address (free text, locality, region, optional coordinates), size with its
  unit, rooms, layout, year built, floors. Country-specific facts (BER,
  Eircode, …) live in pack-validated `attributes`.
- **Offer** — identity is the provider plus its native listing id. Carries the
  url, the market (rent or buy), the price, images, description, posting and
  fetch times, and its versions. Judgments, reactions, and analyses belong to a
  **member**, not the shared offer; `offer get` assembles them for one member.
  `id` is ours and stable; `listing_id` is the provider's stable id and, with
  `url`, the dedup key.

Missing fields stay missing — filters `skip` on absence per their own `missing`
policy (`filters.md`), never on invented defaults.

## Interchange — listing JSON v1

What provider output must validate against *before* normalization. Deliberately
smaller than the domain records: the provider's job ends at faithful capture;
enrichment and defaults belong to normalization. Required: a provider-native
listing id, a url, a market, a price (amount, currency, period), and an address
text. Optional: bedrooms, description, images, posted time, and a free-form
`extra` bag preserved untouched into the offer's raw snapshot.

Providers emit one JSON object per line (JSONL) on stdout, or a JSON array.
Anything failing the schema goes to dead-letter with the validation error
attached.

## Pool, feed, and decisions

Three layers, each with one job:

- **Pool** — shared, durable filter membership. An offer enters the pool when
  it passes the **admin profile** (the pool filter). Failing a later scan does
  not remove it; offers and dwellings are kept regardless.
- **Feed** — a member's disposable filter result over the pool, built with
  their own profile. `to-evaluate` waits for judgment when the gate is on;
  `accepted` flows straight through when it is off. Judged offers stay in the
  feed. The `to-evaluate` queue shows the newest `added_at` first, then a
  stable per-member shuffle (`md5(member_id:offer_id)`), then offer id. Each
  scan stamps all offers it adds with one `added_at`, so a new scan's homes
  arrive as a shuffled batch at the front while older batches keep their
  order.
- **Decision** — a member's durable judgment on one offer, keyed
  `(member, offer)`. It holds an optional **market status**, a **user status**,
  and is created lazily at the first judgment or reaction.

Market statuses are judgment only: `screened`, `shortlisted`, `rejected`,
`held`, `let`, `sold`, `gone`. A filter pass is membership, not a status, so
there is no `seen`/`passed`/`pending`. Triage moves a decision to `screened`,
`rejected`, or `held`; analyse moves a `screened` decision to `shortlisted`,
`rejected`, or `held`. `screened` is triage-only; `shortlist` is
analysis-only. `let`, `sold`, and `gone` close the listing and are final.

User status: `none → viewed | favorited | viewing_requested | visited |
rejected_by_user`. A reaction sets the user status; `shared` records the
interaction but leaves it untouched. Closed listings accept no reactions.

Analyses, interactions, and market events are append-only; the decision holds
the current status. A favorited listing flipping to `gone` is surfaced
explicitly in the next review session ("you may have missed this one").

## Matches

A match is an offer that two or more members like: each one's user status is
`favorited`, `viewing_requested`, or `visited`. It is read from the decisions,
never stored, so there is no second state to keep in step: when a member changes
their mind the match is gone. A member only learns of another's reaction once
they like the offer too. A closed offer stays a match and carries its market
status.

## Staleness and delisting

A scan is a snapshot, not a source of truth about absence: search results can
be loose, capped, or paginated, so a listing missing from a run is not evidence
it is gone. Each offer carries `fetched_at`, the last time a scan retrieved it,
shown as a staleness hint to the user. An offer becomes `gone` only when
delisting is proven — its url no longer resolves (a link check) or the user
says so. A known listing that reappears with changed fields stores a new
version (`offer_versions`), the durable record that a change happened.

## Price of the area

`offer show` and `GET /me/offers/:id` carry `areaPrice`: the price per square
meter of the home, the median of its area (same market, currency, and period),
how many homes it comes from, and a level: `low`, `usual` (within 10%), or
`high`. It comes from every stored home with a known size, read again once a
day, and is absent when the area has fewer than five. The area is the
locality of the address, or its region; a country pack can give a finer one with
`area` (Ireland: the Dublin districts).

## Estimated sale price

`offer get` and `GET /me/offers/:id` also carry `saleEstimate` when there are
enough historical sales with a known size in the home's areas: the predicted
sale price, a low–high range, the median sold price per m², the number of sales
used, a confidence (`low`, `medium`, or `high` from sample size and spread),
the areas used (from the country pack's area hierarchy), the method, and the
as-of time.

It is deterministic: sales from the last three years in the same market,
currency, and period, with a known size, are checked from the most specific
area to broader areas, and through widening size, bedroom, and layout bands
until at least five comparables match. The estimate is the median sold €/m²
times the home's size; the range is the interquartile range. Rentals, homes
without a size, and areas with fewer than five comparable sales have no
estimate.

## Analysis record

Written by `verdict set`, one per tier per offer (a later analyse supersedes the
earlier triage; both kept). Records the tier (triage or analyse), the verdict
(screened, shortlist, reject, or hold), a reason, pros and cons, an optional
price assessment against stored comparables, optional red flags, an optional
recommendation and confidence, the author (agent or user), and the timestamp.

## Interaction record

Written by `interact`: an id, the offer, the action (viewed, favorited,
starred, rejected, viewing-requested, visited, shared), an optional reason, and the
timestamp. `viewed` is recorded when the agent surfaces an offer in a session,
so the digest can distinguish "viewed" from "never shown".
