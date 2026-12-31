# Agent flows

Each flow is defined once here and rendered two ways: as `AGENTS.md`/skill
guidance for external harnesses, and later as system-prompt plus tool wiring
for our own frontend. A flow lists its trigger branches, its steps, and the
criterion that ends it — an agent running the flow needs nothing outside this
file plus the api surface.

- **setup** — triggers: first run, "set me up", new country/market.
  Steps: interview (country defaulting to IE, market, budget + currency,
  areas/commute, layouts/beds/size, deal-breakers, gate) → author one
  bootstrap document:
  - `instance`: `version`, `name`, `country`, `market` (optional `interfaces`,
    default `["cli"]`);
  - `profile`: the admin's search (`budget`, `areas`, `layouts`, `bedrooms`,
    `minSizeM2`, `dealBreakers`, `notes`, `gate`, `feed`);
  - `config`: a `pipeline` enabling the filters that match the answers, and
    empty `providers`/`publishers`.

  Write it with `housing-ops init --file bootstrap.json` (or stdin) → run
  `validate` until green → wire a provider with the add-provider flow.
  A legacy file workspace uses `config import --name <name>` instead; it reads
  the old `config/*.yml`, writes the store, and generates `instance.yml`.
  Done when: `validate` reports all checks ok and `queue` runs empty without
  error.
- **review** — triggers: "what's new", a grown queue, after a scan.
  Steps: `scan` if stale → `feed status`; if the unjudged count is low,
  `feed fill` (next eligible pool offers) → `queue` (the `to-evaluate` view) → walk the
  list in feed order (newest batch first, stably shuffled), triaging each (light verdicts via
  `verdict set --tier triage`) → deep-analyse the keeps → present the shortlist
  with reasons and prices vs comparables.
  Done when: no offer remains in `to-evaluate` that the user hasn't seen, and
  every shown offer has a recorded `viewed`.
- **triage + analyse** — triggers: a `to-evaluate` queue exists.
  Steps: per offer, cheapest judgment first; escalate only survivors to
  analyse; record structured analyses; mark price anomalies and red flags
  explicitly.
  Done when: every queued offer carries a triage verdict, and every kept
  offer carries an analyse record.
- **author-filter** — triggers: "ignore X", "only show me Y", a repeated
  manual rejection pattern.
  Steps: draft the module in `filters.local/` → `filter check` dry-run
  against stored history → show the distribution change → on approval, pin it
  in `config/extensions.yml` and add it to `pipeline.filters` in the shared
  config (`config get`, edit, `config set`).
  Done when: the pin exists, the filter is enabled, and a re-run shows the
  intended distribution shift.
- **add-provider** — triggers: "also check Z", a new country, a source that
  stopped returning results.
  Steps: find the tool or feed → wire a process command (a scraper in
  `providers.local/` wrapped by a command) → `provider test` on a capped sample
  → inspect interchange validity → on approval, pin it in
  `config/extensions.yml` if local and add it to `providers.providers` in the
  shared config with `config set`.
  Done when: `scan --provider <id>` stores real canonical offers.
- **tune-profile** — triggers: "what do I like", repeated holds, "tighten/loosen
  the search".
  Steps: `profile digest` → compare the explicit profile against
  favorited-vs-rejected stats → propose concrete profile or pipeline edits with
  predicted effect → apply on approval via `profile set`, or via
  `config get`/`config set` for the pipeline → `validate`.
  Done when: the user accepts or rejects each proposal, and accepted edits
  validate.
- **validate** — triggers: session start, after any config edit, on any
  command failure.
  Steps: run `validate`, fix findings in order, re-run.
  Done when: all checks green.
- **draft-message** (optional) — triggers: "message the agent about X".
  Steps: draft from the offer + profile context; present for approval.
  Done when: a draft exists. Sending is always the user's own act, outside
  every flow.
