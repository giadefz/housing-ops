# Command surface — the inbound port and its adapters

`ApplicationPort` (`core/ports/application.port.ts`) is the versioned use-case
surface every inbound adapter drives. It extends the capability interfaces
`AdminPort`, `ConfigPort`, `OffersPort`, `JudgmentsPort`, `CatalogPort`, and
`ScanPort`, and owns the shared result types (`VersionInfo`, `Finding`,
`ValidationReport`, `OfferDetail`, `FeedStatus`, …).

`composeApplication(root, dependencies)` (`src/composition/index.ts`) wires the
given adapters into it. `createApplication(root)` (`src/bundled.ts`) supplies
the bundled adapters: SQLite, the filesystem workspace, the system clock, the
Ireland pack. Each inbound adapter has its own entry point. The CLI adapter is
split by concept (`cli/commands/<concept>.ts`) behind a shared `CommandHandler`;
`cli/run.ts` parses argv, dispatches, prints the result, and sets the exit
code. The CLI starts only when `instance.yml` lists `cli`; a missing instance
file still starts it so `init` can create one. Future interfaces (HTTP, MCP)
depend on the same port and build their own result.

Every command prints exactly one result to stdout and logs to stderr:

```json
{ "ok": true, "version": 2, "data": {} }
{ "ok": false, "version": 2, "error": { "code": "…", "message": "…", "hint": "…" } }
```

`housing-ops version` → `{ core: "0.1.0", api: 2 }`. Breaking the result shape or
any command's `data` shape bumps `api`.

## HTTP adapter

`src/adapters/primary/http/` serves the same use cases over JSON HTTP. It starts
only when `instance.yml` lists `http` (`HOUSING_OPS_HTTP_HOST` default
`127.0.0.1`, `HOUSING_OPS_HTTP_PORT` default `3000`). It returns the same
`ok`/`fail` result: HTTP 200 for `ok`, and the status implied by the failure
code (`VALIDATION` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `*_NOT_FOUND`
404, `METHOD_NOT_ALLOWED` 405, `INVALID_TRANSITION` 409, `INTERNAL_ERROR`
500).

Authentication is one seam (`Authenticator.authenticate(request) → Actor |
null`, `Actor = { memberId, role }`). Member routes act only on the
authenticated `memberId`; admin routes require `role: "admin"`. Until Keycloak
lands (M2c), the bundled server uses a development header identity
(`x-housing-ops-member`, `x-housing-ops-role`) and refuses to start unless
`HOUSING_OPS_DEV_AUTH=1` is set.

| Method & path | Access | Use case |
|---|---|---|
| `GET /health` | public | liveness |
| `GET /version` | public | `{ core, api }` |
| `GET /me/profile[?path=]` | member | `profile get` |
| `PUT /me/profile` | member | `profile set` (`{ path, value }`) |
| `GET /me/feed` | member | `feed status` |
| `POST /me/feed/fill` | member | `feed fill` |
| `DELETE /me/feed` | member | `feed empty` |
| `GET /me/queue?status=&limit=` | member | `queue` |
| `GET /me/offers/:id` | member | `offer get` |
| `POST /me/offers/:id/verdict` | member | `verdict set` |
| `POST /me/offers/:id/interactions` | member | `interact` |
| `GET /me/digest` | member | `profile digest` |
| `POST /me/publish-now` | member | `publish now` |
| `GET /admin/config` | admin | `config get` |
| `PUT /admin/config` | admin | `config set` |
| `POST /admin/scan` | admin | `scan` (`{ providerId? }`) |
| `GET /admin/validate` | admin | `validate` |
| `GET /admin/providers` | admin | `provider list` |
| `POST /admin/providers/:id/test` | admin | `provider test` |
| `GET /admin/filters` | admin | `filter list` |
| `POST /admin/filters/:id/check` | admin | `filter check` |

`init` and `config import` stay CLI-only: the local CLI is the bootstrap trust
root (D72). Request bodies are JSON; malformed or schema-invalid bodies return
`VALIDATION`.

| Command | Input | `data` on success |
|---|---|---|
| `init --file <file> [--force]` | bootstrap JSON on stdin or `--file` | `{ instance, database }` — seeds the admin and writes the shared config |
| `config get` | — | the shared config document |
| `config set <file>` | config JSON on stdin or `--file` | the stored config document |
| `config import [--name name] [--force]` | legacy `config/*.yml` in the workspace | `{ instance, database }` |
| `validate` | — | `{ findings: [{ name, ok, detail? }] }` — instance, config, profiles, approvals, database, api |
| `version` | — | `{ core, api }` |
| `scan [--provider id]` | flags | `{ fetched, stored, deadLettered }` — fills the pool, then every member's feed |
| `feed status` | — | `{ total, unjudged, judged }` |
| `feed fill` | — | `{ total, unjudged, judged, added, hasMore }` — one bounded batch below the cursor |
| `feed empty` | — | `{ total, unjudged, judged }` — clears the feed and cursor |
| `queue [--status view] [--limit n]` | flags | `{ offers: [OfferSummary], total }` — default view `to-evaluate`, limit 20 |
| `offer get <id>` | id | `{ offer, decision?, feed?, analyses, interactions, verdicts }` |
| `verdict set <id> --tier triage\|analyse --verdict screened\|shortlist\|reject\|hold --reason text [--pros a,b] [--cons a,b] [--price-assessment text] [--red-flags a,b] [--recommendation text] [--confidence 0-1]` | id + fields | `{ analysisId }` |
| `interact <id> --action viewed\|favorited\|rejected\|viewing-requested\|visited\|shared [--reason text]` | id + fields | `{ interactionId, userStatus }` |
| `profile digest` | — | `{ profile, stats: { favorited, rejected, priceBands, topFeatures, seen }, generatedAt }` |
| `profile get [path]` | optional path | `{ path, value }` |
| `profile set <path> <json-value>` | path + value | `{ path, value }` — validated write |
| `filter list` | — | `{ filters: [{ id, enabled, missing, available }] }` |
| `filter check <id>` | id | `{ evaluated, pass, fail, skip, examples: [{ offerId, outcome, reason }] }` |
| `provider list` | — | `{ providers: [{ id, type, country, markets, enabled }] }` |
| `provider test <id>` | id | `{ fetched, sample: [Listing] }` — capped sample |
| `publish now [--event event] [--limit n]` | flags | `{ event, published }` — re-delivers an event |

The `queue` views are `to-evaluate` plus every judgment status: `screened`,
`shortlisted`, `rejected`, `held`, `let`, `sold`, `gone`. `to-evaluate` lists
feeds; the rest list judged decisions.

`OfferSummary` is the queue entry:
`id, provider, price { amount, currency }, addressShort, bedrooms?, sizeM2?,
layout, marketStatus?, userStatus, fetchedAt`. Full payloads come only from
`offer get` — triage sessions stay cheap by default. The `digest` stats are
`{ favorited: { count, offers }, rejected: { count, reasons }, priceBands:
{ favorited, overall }, topFeatures: { layouts, bedrooms, ber }, seen:
{ viewed, total } }`.
