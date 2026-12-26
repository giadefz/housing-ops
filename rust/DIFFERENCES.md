# Differences from the TypeScript engine

Everything here is on purpose. Anything else that differs is a defect. The steps marked `declared`
in `harness/scenarios/` fail when the difference they name goes away or changes.

## What it refuses

- **Any schema but version 2.** Every command, `help` included, answers `SCHEMA_UNSUPPORTED`. An
  empty file or a missing `_migrations` table counts as version 0. Nothing is migrated.
- **Commands that are not here** answer `NOT_PORTED` and exit 1, with or without a database. The
  menu of `help` marks them `not-ported`, and `profile` as `read-only`.
- **An `instance.yml` that `init` would not write.** The reader is strict on purpose: it may refuse
  a file the engine accepts, never the other way round. `CONFIG_ERROR` for unknown keys, an `auth`
  block, values on more than one line, tabs and control characters, quoted or indented keys,
  backslash escapes, a comment stuck to a quoted value, a trailing comma in an inline list, a
  version not written as `1`, and unquoted values that do not start with a letter or read as null,
  true or false.
- **Damaged rows** answer `INTERNAL_ERROR`; the engine prints or converts some of them: a column of
  an unexpected type, a stored size that is not a number, a favourite whose price has no numeric
  amount (`profile digest`), JSON nested more than 512 levels deep.

## What it answers

- **`housing-ops constructor`**, `toString` and the other names every JavaScript object has: one
  `UNKNOWN_COMMAND` envelope. The engine prints two documents (see [FINDINGS.md](FINDINGS.md), 10).
- **`profile get toString`**, `areas.map`, `__proto__`: `PROFILE_PATH_NOT_FOUND`. A path follows
  own members, list indexes and `length` only.
- **Messages.** Wrong arguments and invalid documents get one sentence instead of the zod report,
  and the text of an `INTERNAL_ERROR` may differ. Exit codes, `error.code` and `error.hint` do not.
- **stderr.** An error is one line with no stack trace, start-up errors included.
- **A database with a missing table or a damaged `members` row.** The engine then fails every
  command, because it reads them all when it starts. Here only the commands that need them fail.

## What it does not read

- **`config/extensions.yml`.** Local filters are not loaded. When the file exists, a warning says so.

## What it leaves beside the database

- A database in WAL mode keeps an empty `housing.db-wal` and a `housing.db-shm` after a read: a
  read-only connection cannot remove them. The engine removes them when it next closes the database.
  `housing.db` itself does not change.

## For the comparison only

- `HOUSING_OPS_FROZEN_NOW`, when set, replaces the clock behind `generatedAt` in `profile digest`.
