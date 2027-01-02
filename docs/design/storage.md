# Storage

Two bundled adapters implement `OfferStorePort`: SQLite (`data/housing.db`, WAL,
single writer) and Postgres (`src/adapters/secondary/storage/postgres/`).
When `HOUSING_OPS_DATABASE_URL` is set the default store is Postgres;
otherwise it is SQLite. Tables mirror the model in `offer.md` and the
multi-tenancy design in both adapters; each adapter owns its row mappers (the
pure domain↔row conversions live in `storage/shared/`).

## Tables

Each table is owned by its DAO module (`<entity>.ts`), which holds the DDL, the
row DTO/mapping, and the queries together. `migrate.ts` collects the
`TableDefinition`s and applies them in dependency order.

- `dwellings` — `(id, address_key UNIQUE, address, size, rooms, layout,
  year_built, floor, floors_total, attributes)`.
- `offers` — `(id, dwelling_id → dwellings, provider, listing_id, url, market,
  price, images, description, posted_at, fetched_at)`,
  `UNIQUE(provider, listing_id)`. No status columns: judgments live in
  `decisions`.
- `offer_versions` — `(offer_id, version)` primary; `fetched_at`, `price`,
  `payload` (raw snapshot).
- `members` — `(id, name, role: admin|member, created_at)`. The built-in admin
  is `local`.
- `invites` — `(email PRIMARY KEY, role, created_at)`. Pending allowlist rows.
- `member_identities` — `(subject PRIMARY KEY, member_id UNIQUE → members,
  email)`. Binds an external identity subject to a member; an invite is
  consumed atomically on first login.
- `decisions` — `(member_id, offer_id)` primary; `market_status` (nullable),
  `user_status`. One member's durable judgment on one offer.
- `pool` — `(offer_id PRIMARY KEY, entered_at)`, index
  `pool_entered (entered_at DESC, offer_id DESC)`. Shared filter membership.
- `feed` — `(member_id, offer_id)` primary; `added_at`, `state:
  to-evaluate|accepted`. A member's disposable filter result over the pool.
- `feed_cursor` — `(member_id PRIMARY KEY, entered_at, offer_id)`. The member's
  place in the pool while filling.
- `config` — `(id INTEGER PRIMARY KEY CHECK (id = 1), document TEXT)`. The one
  shared config blob (pipeline, providers, publishers).
- `member_profiles` — `(member_id PRIMARY KEY → members, profile TEXT)`. One
  profile per member, the admin included.
- `verdicts` — `(run_id, offer_id, filter_id, outcome, reason)`.
- `runs` — `(run_id, provider, started_at, finished_at, stats)`.
- `dead_letter` — `(id, run_id, provider, payload, error, received_at)`.
- `analyses` — `(id, member_id → members, offer_id → offers, …)`,
  append-only.
- `interactions` — `(id, member_id → members, offer_id → offers, action,
  reason?, created_at)`, append-only.
- `market_events` — `(id, offer_id, outcome, observed_at, run_id)`.
- `sales` — `(id, source, source_id, …, market, price_amount/currency/period,
  sold_at, asking_price?, address_key, size_value/unit, layout, rooms,
  attributes, fetched_at)` — normalized historical sales imported from sold
  data; `UNIQUE(source, source_id)`. `sale_areas` holds the ordered area keys of
  each sale for comparable searches.
- `providers_state` — `(provider_id, last_run, last_ok, health,
  consecutive_failures)`.

JSON lives in TEXT columns (nested internals are validated at creation, not
re-validated on read). The `queue` projection joins pool/feed, offers,
dwellings, and decisions into compact rows.

The datastore contract lives in core (`core/ports/store.port.ts`):
`OfferStorePort` (operations) plus `StoreFactory` / `StoreHandle` (opening a
workspace store and closing it). `StoreFactory` methods are async so networked
stores fit the same port. The SQLite adapter implements both
(`createSqliteStore`, `sqliteStoreFactory`); Postgres exposes
`createPostgresStoreFactory(connectionString)`. Composition depends only on the
port, so a new datastore is a new adapter — no core change.

## Config sources

- `instance.yml` (file) — deployment identity: name, country, market,
  interfaces, optional auth. Never cached in the DB.
- `config` / `member_profiles` (store) — the shared pipeline/providers/
  publishers document and every member's search profile. Edited with
  `config set` / `profile set`.
- `config/extensions.yml` (file, CLI-only) — hash-pinned approvals for
  user-authored code.

The DB never caches `instance.yml` or extension approvals. `profile digest`
reads the member profile from the store and joins it with DB stats at call
time, so "what I want" has one home.

## Migrations

Numbered migrations embedded in each store adapter (`MIGRATIONS` list). Each
domain object owns its table text (`<entity>.ts` with its dependencies);
`migrate` only orders and applies them. Applied in order on open and recorded
in `_migrations`.

A fresh store creates the current tables in v1; v2 seeds the built-in admin. An
old SQLite v1 store is detected in v2 (no `members`): it creates the new
tables, seeds the admin, backfills decisions/pool/feed from the old offer
statuses (D101), scopes analyses/interactions, and drops the old status
columns. Postgres starts on the new model and carries its own indexes in the
table statements (feed/decision/analysis/interaction/verdict/offer lookups;
see `.internal/plans/postgres-perf-review.md`). `validate` reads the schema
version (without writing) and says how to resolve a mismatch.
