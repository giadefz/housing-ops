use std::io::{self, Write};
use std::path::PathBuf;
use std::process::ExitCode;
use std::{env, thread};

use housing_ops_rs::cli;

fn main() -> ExitCode {
    let argv = env::args_os()
        .skip(1)
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    let root = env::var_os("HOUSING_OPS_ROOT")
        .map(PathBuf::from)
        .or_else(|| env::current_dir().ok())
        .unwrap_or_default();
    // A document nested to the reader's limit must not overflow, debug builds included.
    let worker = thread::Builder::new()
        .stack_size(16 << 20)
        .spawn(move || cli::run(argv, &root));
    let output = worker
        .ok()
        .and_then(|thread| thread.join().ok())
        .unwrap_or_else(cli::crashed);
    // Not `println!`: a closed pipe is no reason to panic.
    for line in &output.stderr {
        let _ = writeln!(io::stderr(), "{line}");
    }
    let mut stdout = io::stdout().lock();
    let _ = stdout
        .write_all(output.stdout.as_bytes())
        .and_then(|()| stdout.flush());
    ExitCode::from(output.code)
}
