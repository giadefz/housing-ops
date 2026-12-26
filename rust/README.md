# housing-ops in Rust (experiment)

A port of the **reading** half of the engine: same command line, same database, same JSON. The
TypeScript engine in `src/` is the product; this folder touches nothing outside itself and is not
meant to be merged.

It never writes to the database, and it stops if the schema is not version 2.

| Command                                                               | Here |
| --------------------------------------------------------------------- | ---- |
| `version`, `help`                                                     | yes  |
| `queue`, `feed status`, `offer get <id>`                              | yes  |
| `config get`, `profile get [path]`, `provider list`, `profile digest` | yes  |
| `init`, `config set`, `config import`, `validate`                     | no   |
| `scan`, `provider test`, `publish now`                                | no   |
| `feed fill`, `feed empty`, `interact`, `verdict set`, `profile set`   | no   |
| `filter list`, `filter check`                                         | no   |

A command that is not here answers `NOT_PORTED` and exits 1.

## Use it

```sh
cargo build --release --manifest-path rust/Cargo.toml
HOUSING_OPS_ROOT=/path/to/workspace rust/target/release/housing-ops-rs queue --limit 5
```

It needs Rust 1.89 or later and a C compiler: SQLite is compiled in.

## How we know it gives the same answers

`harness/compare.mjs` runs two programs on the same copy of a workspace, with the clock and the
UUIDs of the TypeScript engine frozen, and compares exit code and stdout byte for byte. It also
checks that the Rust program leaves every row and every byte of the database as it was. The
scenarios are `shell`, `reads` and `config`.

```sh
npm ci && npm run build
cargo test --manifest-path rust/Cargo.toml
cargo build --manifest-path rust/Cargo.toml
node rust/harness/compare.mjs --ts-main dist/adapters/primary/cli/main.js \
  --b rust/target/debug/housing-ops-rs --scenario reads --work /tmp/ho
node rust/harness/selftest.mjs --ts-main dist/adapters/primary/cli/main.js --work /tmp/ho
node rust/harness/coexist.mjs --ts-main dist/adapters/primary/cli/main.js \
  --b rust/target/debug/housing-ops-rs --work /tmp/ho
```

`selftest` breaks the output on purpose in nine ways and checks that each one is noticed.
`coexist` reads while the TypeScript side is writing; with `--break 1` to `5` it spoils one of its
own checks, which must then fail. With `--identical`, `--b` can be another build of the TypeScript
engine: the same tool then compares two versions of it.

Differences that are meant are in [DIFFERENCES.md](DIFFERENCES.md). What the work showed about the
TypeScript engine is in [FINDINGS.md](FINDINGS.md).

## Not supported

- Local filters: they are JavaScript modules, and this program cannot load them.
- Use as a library: whatever imports `composeApplication` needs the TypeScript engine.
- Creating or migrating a database.

Tried on Windows 11 with Node 22.20 and Rust 1.100. Not tried on Linux or macOS. Test homes are
invented. License: the one of the repository, [../LICENSE](../LICENSE).
