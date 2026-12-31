# Deploy — compose (app + Keycloak + Postgres)

`compose.yaml` runs one instance as a small service: the Node app (HTTP API +
BFF auth), a scan scheduler, Keycloak (OIDC), and Postgres (housing-ops store
plus Keycloak's own database). The Dockerfile builds the TypeScript app into a
slim runtime image with Python and the process-provider dependencies
(`requests`, `daftlistings`).

## Quickstart

```bash
cp .env.example .env          # change secrets before using beyond localhost
docker compose up --build -d
# or: docker-compose up --build -d (standalone Compose)
```

Services:

- **keycloak-google** — one-shot; turns on Google login when `.env` has its values.
- **postgres** — `postgres:16`; the init script creates the `keycloak`
  database alongside `housing_ops`. Data lives in the `postgres-data` volume.
- **keycloak** — `quay.io/keycloak/keycloak:26.0`, realm `housing-ops`
  imported from `compose/keycloak/realm.json`. Admin console at
  `http://localhost:8080/admin` (`KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD`).
  Public issuer: `http://localhost:8080/realms/housing-ops`.
- **bootstrap** — one-shot service on the same image. On a fresh `workspace`
  volume it runs `init --file compose/bootstrap.json` (creates `instance.yml`,
  the shared config, and the `local` admin profile) and invites
  `HOUSING_OPS_ADMIN_EMAIL` as admin (`member invite`). It is a no-op when
  `instance.yml` already exists.
- **app** — the HTTP server on `http://localhost:3000`, using Postgres and
  Keycloak; it also serves the built CasaMatch frontend at `/`. `HOUSING_OPS_OIDC_INTERNAL_URL=http://keycloak:8080` makes the
  server fetch discovery/token/JWKS over the compose network while validating
  the public issuer `http://localhost:8080/...` and redirecting the browser to
  it.
- **scanner** — the same image running `scan` immediately on start and then
  every `HOUSING_OPS_SCAN_INTERVAL_SECONDS` (default `14400`, four hours). A
  scan fetches providers into the pool and adds newly eligible offers to every
  member's feed, so feeds update without a manual CLI run. Stop this service
  (`docker compose stop scanner`) to pause scheduled scans; the admin scan
  button still works.
- **local mounts** — the compose app and scanner mount the workspace's
  `filters.local/`, `providers.local/`, and `config/` (and `providers.local/`
  at `/app/providers.local` because process-provider commands resolve relative
  to `/app`). `HOUSING_OPS_BOOTSTRAP` can point the one-shot bootstrap at a
  different bootstrap JSON (default `./compose/bootstrap.json`); local
  experiments use a gitignored file such as `./data/bootstrap.local.json`.

The realm import configures client `housing-ops` (confidential, standard flow
+ PKCE S256), redirect URI `http://localhost:3000/auth/callback`, web origin
`http://localhost:3000`, and an audience mapper so access tokens carry
`aud: housing-ops`. The client secret defaults to
`housing-ops-dev-secret` (`HOUSING_OPS_CLIENT_SECRET` env on the app) — change
it in both places for anything real.

## Signing in

1. Open `http://localhost:3000/auth/login` (or send the browser there; an
   optional `?returnTo=/some/path` redirects back after login).
2. Open `http://localhost:3000/` — the frontend redirects to Keycloak and
   comes back to the deck. Authenticate at Keycloak. The verified email must
   match a pending invite. The first login consumes the invite, creates the
   member with its role, and binds the Keycloak subject; later logins resolve
   by subject. A new member gets a small "Set up your search" form and then
   sees the offers waiting in their feed.
3. The callback sets an `HttpOnly; SameSite=Lax` session cookie and redirects
   to `returnTo` (same-origin path, default `/`). `POST /auth/logout` clears the
   cookie and redirects to Keycloak's `end_session_endpoint` (with
   `id_token_hint` and `post_logout_redirect_uri`), so signing out also ends
   the Keycloak SSO session and does not immediately log the user back in.
   Sessions are kept in app memory — restarting the app logs everyone out, and
   the service is meant to run as one replica for now.

For a quick local user: in the Keycloak admin console create a user in realm
`housing-ops` with the invited email, set a password, and mark **Email
verified** (unverified emails are not accepted for invite binding).

### Sign in with Google

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients)
   create an OAuth client of type **Web application**, with this redirect URI:
   `http://localhost:8080/realms/housing-ops/broker/google/endpoint`. While the
   consent screen is in "Testing", add both Google accounts as test users.
2. Put its two values in `.env`, as `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`, and run `docker compose up --build -d`. The one-shot
   service `keycloak-google` adds the Google button to the login page, on a realm
   already in use too; `docker compose logs keycloak-google` says how it went.
3. Invite each person with the address of their Google account
   (`member invite`, below). Google returns a verified email, which binds the
   invite the same way; anybody else is refused.

Somebody who already signs in with a password under the same address is asked for
that password once, to link the two: member, votes and profile stay the same.
If their Keycloak user has another address (`admin@example.com`, say), change it
to the Google one first, in Keycloak admin → Users, and do not invite them again:
otherwise Google opens a second, empty member.

Emptying the two values later does not turn Google off: disable it in Keycloak
admin → Identity providers.

API clients use a bearer token from Keycloak (`Authorization: Bearer <jwt>`)
with `aud: housing-ops`; direct access grants are disabled in the default
realm, so obtain tokens through a client configured for your tooling.

## CLI access to the deployed workspace

```bash
docker compose run --rm app node dist/adapters/primary/cli/main.js validate
docker compose run --rm app node dist/adapters/primary/cli/main.js member list
docker compose run --rm app node dist/adapters/primary/cli/main.js member invite someone@example.com --role member
```

`HOUSING_OPS_ROOT=/workspace` points at the `workspace` volume where
`instance.yml` lives; the CLI talks to the same Postgres.

## Configuration and production notes

- **Changing origins:** `compose/bootstrap.json` (`instance.auth.issuer`,
  `auth.audience`), `compose/keycloak/realm.json` (`redirectUris`,
  `webOrigins`, `attributes["post.logout.redirect.uris"]`, client secret),
  `compose.yaml` (`KC_HOSTNAME`, `HOUSING_OPS_PUBLIC_URL`), and the Google/KP
  redirect URIs must agree. The post-logout redirect must cover the deployed
  app origin (the logout flow sends `post_logout_redirect_uri` as
  `HOUSING_OPS_PUBLIC_URL` + `/`); otherwise Keycloak rejects the redirect. Use
  HTTPS in real deployments — the app sets `Secure` cookies when
  `HOUSING_OPS_PUBLIC_URL` starts with `https://`.
- **Secrets:** `.env` (gitignored) supplies Postgres, Keycloak admin, and the
  app client secret; never put them in `instance.yml`. Do not set
  `HOUSING_OPS_DEV_AUTH` in compose.
- **Data:** `docker compose down` keeps volumes; `docker compose down -v`
  wipes Postgres and the workspace.
- **Keycloak edits:** the realm JSON is imported only when the realm does not
  exist yet (or after wiping the Keycloak database). Google comes from
  `.env` (above); configure other identity providers and extra clients in the admin console or export a new realm JSON.
- **Resetting the instance:** remove `/workspace/instance.yml` from the
  `workspace` volume (or `down -v`) and restart `bootstrap`.
