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
{
  "ok": false,
  "version": 2,
  "error": {
    "code": "VALIDATION",
    "message": "validation failed",
    "hint": "…",
    "details": [{ "path": "budget.max", "message": "…" }]
  }
}
```

`housing-ops version` → `{ core: "0.1.0", api: 2 }`. Breaking the result shape or
any command's `data` shape bumps `api`.

Failures are typed application errors (`AppError`) carrying a stable `code`, a
category, an optional neutral `hint`, structured `details` (e.g. validation
issues), and a `cause` chain. Unknown errors never echo their message: the wire
gets `{ code: "INTERNAL_ERROR", message: "internal error" }`, while the full
chain goes to stderr/logs. Retryable storage failures surface as
`STORAGE_UNAVAILABLE`.

## HTTP adapter

`src/adapters/primary/http/` serves the same use cases over JSON HTTP, and the
built frontend from `web/dist` (`HOUSING_OPS_WEB_DIR` overrides the path). It
starts only when `instance.yml` lists `http` (`HOUSING_OPS_HTTP_HOST` default
`127.0.0.1`, `HOUSING_OPS_HTTP_PORT` default `3000`). `GET /` and built asset
paths serve the static app; API prefixes (`/me`, `/admin`, `/auth`, `/health`,
`/version`) stay JSON, and unknown extensionless paths fall back to
`index.html`.

- **Success** — HTTP 200 with the `ok` result envelope (`{ ok: true, version,
  data }`, `application/json`).
- **Failures** — RFC 9457 Problem Details (`application/problem+json`):
  `type` (`https://housing-ops.dev/problems/<code-slug>`), `title`, `status`,
  `detail` (safe message), `instance` (request path), plus extension members
  `code`, optional `hint`, optional `errors: [{ pointer, detail }]` for
  validation issues, and `requestId`. Every response carries an
  `x-request-id` header matching `requestId`.
- **Status** follows the error category: validation 400, unauthenticated 401,
  forbidden 403, not found 404, method not allowed 405, conflict 409, upstream
  502, unavailable 503 (with `Retry-After: 1` when retryable), internal 500.
  Unknown errors return 500 with `detail: "internal error"`; the full error
  and cause chain is logged with the request id.

Authentication is one seam (`Authenticator.authenticate(request) → Actor |
null`, `Actor = { memberId, role }`). Member routes act only on the
authenticated `memberId`; admin routes require `role: "admin"`. When
`instance.yml` sets `auth.issuer` and `auth.clientId`, the server uses Keycloak:

- **API tokens** — `Authorization: Bearer <jwt>` is verified against the
  issuer's discovery/JWKS (`iss`, `aud` = `auth.audience` or `auth.clientId`,
  `exp`, signature).
- **BFF sessions** — `GET /auth/login` starts an authorization-code + PKCE
  login (redirects to the issuer); `GET /auth/callback` exchanges the code,
  verifies the ID token, binds the identity, sets an `HttpOnly; SameSite=Lax`
  session cookie, and redirects to `returnTo` (same-origin path, default `/`);
  `POST /auth/logout` clears the local session cookie and redirects to the
  issuer's `end_session_endpoint` with the session's `id_token_hint` and
  `post_logout_redirect_uri` set to the public app URL, ending the Keycloak SSO
  session too; if discovery fails it falls back to `/`. Sessions live in process
  memory (`HOUSING_OPS_PUBLIC_URL` sets the redirect base;
  `HOUSING_OPS_CLIENT_SECRET` is the confidential-client secret).
- **Invites** — a first login by a verified email consumes a pending invite
  (`email → role`), creates the member, and binds the Keycloak `sub` to it.
  Later logins resolve by `sub`; role comes from the bound member row. A new
  member creates their own profile with `POST /me/profile` before filling a
  feed; `PUT /me/profile` edits a dotted path afterwards.
- Without Keycloak auth, the server uses the development header identity
  (`x-housing-ops-member`, `x-housing-ops-role`) only when
  `HOUSING_OPS_DEV_AUTH=1`; otherwise it refuses to start.

| Method & path | Access | Use case |
|---|---|---|
| `GET /health` | public | liveness |
| `GET /version` | public | `{ core, api }` |
| `GET /me/profile[?path=]` | member | `profile get` |
| `POST /me/profile` | member | create the member's profile (fails `PROFILE_EXISTS`) |
| `PUT /me/profile` | member | `profile set` (`{ path, value }`) |
| `GET /me/feed` | member | `feed status` |
| `POST /me/feed/fill` | member | `feed fill` |
| `DELETE /me/feed` | member | `feed empty` |
| `GET /me/queue?status=&limit=` | member | `queue` |
| `GET /me/matches` | member | `match list` |
| `GET /me/offers/:id` | member | `offer get` — includes `offer`, `dwelling`, decision, feed, analyses, interactions, verdicts, `areaPrice`, and `saleEstimate` |
| `POST /me/offers/:id/verdict` | member | `verdict set` |
| `POST /me/offers/:id/analyse` | member | `agent analyse` — body `{ force? }` |
| `POST /me/offers/:id/interactions` | member | `interact` |
| `GET /me/digest` | member | `profile digest` |
| `POST /me/publish-now` | member | `publish now` |
| `GET /admin/members` | admin | `member list` — `{ members, invites }` |
| `POST /admin/invites` | admin | `member invite` (`{ email, role? }`) |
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
`VALIDATION` with `errors` JSON pointers (e.g. `/budget/max`).

| Command | Input | `data` on success |
|---|---|---|
| `init --file <file> [--force]` | bootstrap JSON on stdin or `--file` | `{ instance, database }` — seeds the admin and writes the shared config |
| `config get` | — | the shared config document |
| `config set <file>` | config JSON on stdin or `--file` | the stored config document |
| `config import [--name name] [--force]` | legacy `config/*.yml` in the workspace | `{ instance, database }` |
| `member list` | — | `{ members, invites }` |
| `member invite <email> [--role admin\|member]` | email + role (default `member`) | the pending invite `{ email, role, createdAt }` |
| `validate` | — | `{ findings: [{ name, ok, detail? }] }` — instance, config, profiles, approvals, database, api |
| `version` | — | `{ core, api }` |
| `scan [--provider id]` | flags | `{ fetched, stored, deadLettered }` — fills the pool, then every member's feed |
| `feed status` | — | `{ total, unjudged, judged }` |
| `feed fill` | — | `{ total, unjudged, judged, added, hasMore }` — fills from pool batches below the cursor (skips batches with nothing eligible) |
| `feed empty` | — | `{ total, unjudged, judged }` — clears the feed and cursor |
| `queue [--status view] [--limit n]` | flags | `{ offers: [OfferSummary], total }` — default view `to-evaluate`, limit 20 |
| `match list` | — | `{ matches: [{ offer: OfferSummary, likedBy: [{ memberId, name, userStatus }] }] }` — offers this member and at least one other both like, newest match first |
| `offer get <id>` | id | `{ offer, decision?, feed?, analyses, interactions, verdicts, areaPrice?, saleEstimate? }` |
| `sales import [--file <jsonl>]` | JSONL on stdin or file, one normalized `SaleInput` per line | `{ imported, total }` — normalizes address/area keys through the active country pack and upserts historical sales |
| `verdict set <id> --tier triage\|analyse --verdict screened\|shortlist\|reject\|hold --reason text [--pros a,b] [--cons a,b] [--price-assessment text] [--red-flags a,b] [--recommendation text] [--confidence 0-1]` | id + fields | `{ analysisId }` |
| `agent analyse <offer-id> [--force]` | id | `{ analysisId, analysis: { tier: "analyse", verdict: shortlist\|reject\|hold, reason, pros, cons, priceAssessment?, redFlags?, recommendation?, confidence? }, reused?, model?, usage? }` |
| `interact <id> --action viewed\|favorited\|starred\|rejected\|viewing-requested\|visited\|shared [--reason text]` | id + fields | `{ interactionId, userStatus }` |
| `profile digest` | — | `{ profile, stats: { favorited, rejected, priceBands, topFeatures, seen }, generatedAt }` |
| `profile get [path]` | optional path | `{ path, value }` |
| `profile set <path> <json-value>` | path + value | `{ path, value }` — validated write |
| `filter list` | — | `{ filters: [{ id, enabled, missing, available }] }` |
| `filter check <id>` | id | `{ evaluated, pass, fail, skip, examples: [{ offerId, outcome, reason }] }` |
| `provider list` | — | `{ providers: [{ id, type, country, markets, enabled }] }` |
| `provider test <id>` | id | `{ fetched, sample: [Listing] }` — capped sample |
| `publish now [--event event] [--limit n]` | flags | `{ event, published }` — re-delivers an event |

The `queue` views are `to-evaluate` plus every judgment status. `to-evaluate`
lists feeds and is ordered newest batch first (`feed.added_at DESC`), then by a
stable per-member hash of member and offer id (`md5(member_id:offer_id)`), then
offer id. A scan gives all offers it adds the same `added_at`, keeping each
batch stably shuffled at the front. The judged views use `screened`,
`shortlisted`, `rejected`, `held`, `let`, `sold`, `gone`.

`OfferSummary` is the queue entry:
`id, provider, price { amount, currency }, addressShort, bedrooms?, sizeM2?,
layout, marketStatus?, userStatus, fetchedAt`. Full payloads come only from
`offer get` — triage sessions stay cheap by default. The `digest` stats are
`{ favorited: { count, offers }, rejected: { count, reasons }, priceBands:
{ favorited, overall }, topFeatures: { layouts, bedrooms, ber }, seen:
{ viewed, total } }`. `favorited` is the member's current decisions with user
status `favorited`, `viewing_requested`, or `visited` — undoing a like removes
it from the digest.

## Agent

`agent analyse` asks a language model about one offer and records the answer as
an `analyse` verdict with author `agent`.

- The offer must be in the member's feed (`OFFER_NOT_IN_FEED`) and on the market:
  an offer seen let, sold or gone, by anyone, is refused (`INVALID_TRANSITION`).
- An analysis already recorded is returned again (`reused: true`) without a call;
  `force` asks again.
- A `shortlist` on an offer the member's filters turn down is recorded as `hold`.
- Sent to the model: the listing and dwelling facts, the price against its area,
  and the member's market, budget, areas, layouts, bedrooms, minimum size,
  deal breakers and notes. Never the place, name, email, id or any other field.

Each call may cost money. One member has one analysis running at a time: the same
offer asked again meanwhile shares the result, another offer gets `AGENT_BUSY`
(409). Too many calls get `AGENT_RATE_LIMITED` (429). The counts live in the
process: a restart clears them, and each CLI run is its own process.

| Environment variable | Meaning |
|---|---|
| `HOUSING_OPS_AGENT_API_KEY` | required |
| `HOUSING_OPS_AGENT_MODEL` | required |
| `HOUSING_OPS_AGENT_BASE_URL` | an OpenAI-compatible API, default `https://api.openai.com/v1` |
| `HOUSING_OPS_AGENT_TIMEOUT_MS` | default `60000` |
| `HOUSING_OPS_AGENT_MAX_PER_DAY` | calls per member in 24 hours, default `20` |
| `HOUSING_OPS_AGENT_MIN_INTERVAL_MS` | between two calls of a member, default `10000` |

Without key and model the application starts as usual and the call fails with
`AGENT_UNAVAILABLE` (503). A model that cannot be reached or answers with
something unusable gives `AGENT_ERROR` (502), and nothing is recorded.
