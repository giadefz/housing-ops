//! The start-up warnings about a profile and a pipeline that do not line up, as
//! `filters/coverage.ts` words them.

use crate::jsval::{JsObject, JsValue};
use crate::schema;
use crate::store::Workspace;

/// The bundled filters, each with the only profile member it reads.
const FILTERS: [(&str, &str); 5] = [
    ("budget", "budget"),
    ("bedrooms", "bedrooms"),
    ("location", "areas"),
    ("type", "layouts"),
    ("size", "minSizeM2"),
];
/// The order in which an ignored member is reported.
const PROFILE_KEYS: [&str; 5] = ["budget", "areas", "layouts", "bedrooms", "minSizeM2"];

/// Empty without a valid profile, and when the database cannot be read: there the engine
/// dies before it warns, and the command that needs the table fails on its own.
pub(crate) fn profile_gaps(workspace: &Workspace) -> Vec<String> {
    let Ok(database) = workspace.database() else {
        return Vec::new();
    };
    let (Ok(Some(Ok(JsValue::Obj(profile)))), Ok(config)) =
        (schema::profile(database), schema::config(database))
    else {
        return Vec::new();
    };
    let config = config.and_then(Result::ok);
    let stages = config
        .iter()
        .flat_map(|config| schema::entries(config, "pipeline", "filters"));
    gaps(stages, &profile)
}

fn gaps<'a>(stages: impl Iterator<Item = &'a JsObject>, profile: &JsObject) -> Vec<String> {
    let set = |key: &str| {
        profile
            .get(key)
            .is_some_and(|value| *value != JsValue::Arr(Vec::new()))
    };
    let mut read = Vec::new();
    let mut lines = Vec::new();
    for stage in stages.filter(|stage| stage.get("enabled") == Some(&JsValue::Bool(true))) {
        let Some(JsValue::Str(id)) = stage.get("id") else {
            continue;
        };
        let Some((id, key)) = FILTERS.iter().find(|(name, _)| id.as_str() == Some(name)) else {
            continue;
        };
        read.push(*key);
        if !set(key) {
            lines.push(format!(
                "filter \"{id}\" reads profile.{key}, which is not set"
            ));
        }
    }
    for key in PROFILE_KEYS {
        if !read.contains(&key) && set(key) {
            lines.push(format!(
                "profile.{key} is set but no enabled filter reads it (ignored)"
            ));
        }
    }
    lines
}
