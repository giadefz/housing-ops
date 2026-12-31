# Config

An instance has three config sources:

- **`instance.yml`** at the workspace root — deployment identity.
- **The store** — one shared config document plus one profile per member.
- **`config/extensions.yml`** — CLI-only approvals for user-authored code.

Every read is validated; `validate` re-validates all three and reports each
failure with its source, path, and fix.

## `instance.yml`

```yaml
version: 1
name: Home
country: ie
market: rent # rent | buy
interfaces:
  - cli # cli | http | mcp
# auth:                      # only for networked interfaces
#   issuer: https://…        # OIDC issuer (Keycloak realm URL)
#   clientId: housing-ops
#   audience: housing-ops    # API token audience; defaults to clientId
```

`country` and `market` are the instance's hard limits; every member profile
must agree. `interfaces` must be non-empty. The CLI starts only when `cli` is
listed; a missing `instance.yml` still starts it so `init` can create the file.
Secrets are read from the environment, never from this file:
`HOUSING_OPS_CLIENT_SECRET` for the Keycloak client,
`HOUSING_OPS_PUBLIC_URL` for the browser redirect base (default
`http://$HOUSING_OPS_HTTP_HOST:$HOUSING_OPS_HTTP_PORT`), and
`HOUSING_OPS_DATABASE_URL` to select Postgres; `HOUSING_OPS_OIDC_INTERNAL_URL` points server-to-server OIDC calls at an internal Keycloak origin when the public issuer is browser-facing (compose uses `http://keycloak:8080`). When `auth.issuer` and
`auth.clientId` are set, the HTTP adapter validates bearer tokens and runs the
BFF login flow (`<publicUrl>/auth/callback` must be a registered redirect URI
in Keycloak). Members sign in by invite: an admin creates a pending
`email → role` invite (`member invite` on the local CLI, or `POST
/admin/invites` over the admin API); the first verified login consumes it and
binds the Keycloak subject to the member.

## Bootstrap

```bash
housing-ops init --file bootstrap.json   # or pipe the JSON on stdin
```

```json
{
  "instance": { "version": 1, "name": "Home", "country": "ie", "market": "rent" },
  "profile": {
    "market": "rent",
    "country": "ie",
    "budget": { "max": 2200, "currency": "EUR" },
    "areas": ["Dublin 8"],
    "gate": true
  },
  "config": {
    "pipeline": { "version": 1, "filters": [] },
    "providers": { "version": 1, "providers": [] },
    "publishers": { "version": 1, "publishers": [] }
  }
}
```

`init` writes `instance.yml`, the shared config, and the admin profile
(`local`) in one step. It refuses to replace an existing instance unless
`--force`. The admin profile is also the **pool filter**: the hard ceiling on
what enters the shared pool.

## Shared config (store)

The `config` table holds one JSON document:

```json
{
  "pipeline": {
    "version": 1,
    "filters": [{ "id": "budget", "enabled": true, "missing": "skip" }]
  },
  "providers": { "version": 1, "providers": [] },
  "publishers": { "version": 1, "publishers": [] }
}
```

- **`pipeline`** — the ordered filter list (`id`, `enabled`,
  `missing: skip|fail`). Filters read the acting profile; there is no
  per-filter config (see `filters.md`).
- **`providers`** — process providers: `id`, `type: process`, `country`,
  `markets`, `enabled`, `command`, `args`, `env`, `output: jsonl|json`,
  optional `timeoutMs` (see `providers.md`).
- **`publishers`** — process publishers: `id`, `type: process`, `enabled`,
  `events`, `command`, `args`, `env`, optional `timeoutMs` (see
  `publishers.md`).

Read and replace it with:

```bash
housing-ops config get
housing-ops config set config.json   # or pipe JSON on stdin
```

Tags in the nested documents are the legacy file-format version tags
(`version: 1`); they stay so the same schemas validate imported files.

## Profiles (store)

One profile per member, keyed by member id, in `member_profiles`. The CLI acts
as `local`:

```json
{
  "market": "rent",
  "country": "ie",
  "budget": { "max": 2200, "currency": "EUR", "min": 900 },
  "areas": ["Dublin 8"],
  "layouts": ["apartment"],
  "bedrooms": { "min": 1, "max": 3 },
  "minSizeM2": 45,
  "dealBreakers": ["no pets"],
  "notes": "quiet street, near a park",
  "place": { "name": "Work", "lat": 53.3498, "lng": -6.2603 },
  "gate": true,
  "recheckHours": 48,
  "feed": { "target": 50, "batch": 100 }
}
```

`place` is optional: the web app shows how far every home is from it. It filters
nothing. `gate` (default `true`) decides whether a feed pass waits in `to-evaluate` or
flows straight through as `accepted`. `feed` is optional and bounds manual
`feed fill`. Each member's profile narrows the shared pool; it never widens it.

```bash
housing-ops profile get [path]
housing-ops profile set <path> <json-value>
housing-ops profile digest
```

A member invited through Keycloak starts with no profile: they create it over
the API with `POST /me/profile` (a full validated profile) and edit it with
`PUT /me/profile` (`{ path, value }`). The CLI acts as the `local` admin,
whose profile is created by `init` / `config import`.

## Extensions

`extensions.yml` lists approvals for user-authored code:

```yaml
version: 1
approvals:
  - id: budget-ie
    kind: filter # filter | provider | publisher | storage
    path: filters.local/budget-ie.ts
    sha256: …
    approved_at: 2026-10-18T12:00:00Z
```

A file whose hash changed is refused at load with the re-approval command.
Nothing in `*.local/` runs unapproved. Extensions stay CLI-only; the service
interfaces do not load them.

## Validation

`validate` reads `instance.yml`, the store (config, admin profile, member
profiles), and `extensions.yml`. It checks schemas, country/market identity
against the instance, extension hashes, database presence, and schema/API
compatibility. A file-based workspace from v1 is migrated on first open; use
`config import` to move its old config into the store.

## Legacy workspaces

```bash
housing-ops config import --name Home   # add --force to replace instance.yml
```

Reads `config/profile.yml`, `config/pipeline.yml`, `config/providers.yml`, and
`config/publishers.yml`, writes the shared config and admin profile, and
generates `instance.yml` from the profile. `config/extensions.yml` is left in
place. If `data/housing.db` already exists, the same command opens and migrates
it to the multi-member model: the built-in admin (`local`) is seeded, old
offer statuses become decisions/pool/feed entries, and analyses/interactions
are scoped to `local` (D101) — history is kept. After import, edit through the
store commands — the old YAML files are no longer read by the engine.
