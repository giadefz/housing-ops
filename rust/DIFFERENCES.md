# Differences from the TypeScript engine

Everything here is on purpose. Anything else that differs is a defect. A step marked `declared` in
`harness/scenarios/` fails when this program stops answering what the step says, and when the engine
starts to answer the same.

## What it refuses

- **Any schema but version 2.** Every command, `help` included, answers `SCHEMA_UNSUPPORTED`. An
  empty file or a missing `_migrations` table counts as version 0. Nothing is migrated.
- **Commands that are not here** answer `NOT_PORTED` and exit 1, with or without a database. The
  menu of `help` marks them `not-ported`, and `profile` as `read-only`.
- **An `instance.yml` that `init` would not write.** The reader is strict on purpose: it may refuse
  a file the engine accepts, never the other way round. It takes one `key: value` per line, plain or
  quoted values, `interfaces` as a list in either form, and comments. The rest is a `CONFIG_ERROR`,
  valid YAML included: unknown keys and the `auth` block, `---` and `...`, a whole file in braces, a
  space before the colon, quoted or indented keys, values on more than one line, tabs and control
  characters, backslash escapes, a comment stuck to a quoted value or to a list, a trailing comma in
  a list, a version not written as `1`, and unquoted values that do not start with a letter or read
  as null, true or false.
- **Damaged rows** answer `INTERNAL_ERROR`; the engine prints or converts some of them: a column of
  an unexpected type, a stored size that is not a number, a favourite whose price has no numeric
  amount (`profile digest`), JSON nested more than 512 levels deep.

## What it answers

- **`housing-ops constructor`**, `toString` and the other names every JavaScript object has: one
  `UNKNOWN_COMMAND` envelope. The engine answers `INTERNAL_ERROR`, and for these two it prints
  another document first (see [FINDINGS.md](FINDINGS.md), 10).
- **`profile get toString`**, `areas.map`, `__proto__`: `PROFILE_PATH_NOT_FOUND`. A path follows
  own members, list indexes and `length` only.
- **Messages.** Wrong arguments and invalid documents get one sentence instead of the zod report,
  and the text of an `INTERNAL_ERROR` may differ. Exit codes, `error.code` and `error.hint` do not.
- **stderr.** An error is one line with no stack trace, start-up errors included.
- **A database without the `config`, `members` or `member_profiles` table, or with a damaged
  `members` row.** The engine fails every command, because it reads them when it starts. Here only
  the commands that need them fail: on such a database this program answers where the engine
  refuses.

## What it does not read

- **`config/extensions.yml`.** Local filters are not loaded. When the file exists, a warning says so.

## What it leaves beside the database

- A database in WAL mode keeps an empty `housing.db-wal` and a `housing.db-shm` after a read: a
  read-only connection cannot remove them. The engine removes them when it next closes the database.
  `housing.db` itself does not change.

## For the comparison only

- `HOUSING_OPS_FROZEN_NOW`, when set, replaces the clock behind `generatedAt` in `profile digest`.
