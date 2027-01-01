# housing-ops — agent guide

A deterministic housing-search backend. It fetches listings from **providers**,
filters them into a shared **pool**, builds each member's **feed**, and stores
everything in the instance's SQLite database. It makes no LLM calls of its own —
you are the interface: you run its commands and read the JSON they print.

## Memory

This workspace keeps a private, gitignored memory of the user: `MEMORY.md` and
`memory/`. Read `MEMORY.md` before answering anything that depends on the user's
circumstances, taste, or communication style, and keep it current — the protocol
is `.agents/skills/house-memory/`.

## Start here

Run `housing-ops validate` first: it checks config, database, and version
compatibility, and tells you how to fix anything it finds. Green means you're
ready to work.

First session, or a new country/market? Run the **setup** flow: interview the
user, author one bootstrap document (`instance`, admin `profile`, shared
`config`), and write it with `housing-ops init --file <file>`. A legacy
file-based workspace uses `housing-ops config import`. See
`docs/design/flows.md`.

## Stay out of the core

Extend housing-ops from the workspace; never change its code. Everything you are
allowed to create lives beside the core:

- **Config** — `instance.yml` at the root (deployment identity), the shared
  config and member profiles in the store (`config get/set`,
  `profile get/set`), and `config/extensions.yml` for approvals.
- **Local modules** — `providers.local/` (scrapers and wrappers),
  `filters.local/`, and any command you point a publisher at. Local modules are
  approved and hash-pinned in `config/extensions.yml` before they run.

`src/` is the core: the deterministic engine, its ports, and the bundled
adapters. **Never edit `src/`.** If the core cannot do what the user asked, the
answer is a new local extension or a config change — never a patch to the
engine. Leaving `src/` untouched is what keeps the core replaceable and
upgradeable.

Changing `src/` is a different job — maintaining housing-ops itself, not using
it (see the developer section at the bottom).

## The loop

scan → feed fill → queue → triage → analyse → interact → digest.

- `housing-ops scan` fetches, filters, stores — deterministic, zero AI cost. It
  fills the shared pool and every member's feed.
- `housing-ops feed status` shows the feed; `feed fill` adds the next eligible
  offers from the pool; `feed empty` clears it.
- `housing-ops queue` is the to-evaluate list.
- Judge with `verdict set` — cheap `triage` first, then `analyse` the keepers.
- Record the user's reactions with `interact`; read `profile digest` to learn
  what they like.

Every session — setup, review, triage + analyse, author-filter, add-provider,
tune-profile, validate — is defined in `docs/design/flows.md`. Run the flow end
to end rather than improvising.

## Reach for a doc by the branch that matches

- **Running a command or reading its output** — `docs/design/api.md`: the
  commands and their JSON results (stdout = result, stderr = logs).
- **Editing config** — `docs/design/config.md`: `instance.yml`, the store's
  shared config and profiles, and `extensions.yml`.
- **Running the service / compose** — `docs/design/deploy.md`: app +
  Keycloak + Postgres, bootstrap, invites, and hosted settings.
- **Adding a source** ("add a provider", "scrape <portal>") —
  `skills/write-provider/`: how to write and test one.
- **Changing the app** (`web/`: a screen, a button, a style) —
  `skills/write-frontend/`: where code goes, the rules, and the checks to run.
- **Pushing matches elsewhere** ("notify me", "Telegram", "webhook", "add a
  publisher") — `skills/write-publisher/`: how to write a process publisher.

Providers and publishers are user-side: the repo ships the machinery, not the
implementations.

## Maintaining housing-ops itself

Design work on the core is separate from using it. The design log, house rules,
and phase plans are maintainer material kept in the gitignored `.internal/`
folder — they are intentionally not part of this repo.
