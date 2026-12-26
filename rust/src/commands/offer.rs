//! `offer get <id>`: an offer and everything recorded against it.

use rusqlite::params_from_iter;

use super::{MARKET_STATUSES, USER_STATUSES};
use crate::cli::{Failure, ParsedArgs, object};
use crate::jsval::{JsObject, JsString, JsValue};
use crate::store::{Database, Kind, MEMBER, Workspace, record};

use Kind::{Json, Nullable, Number, OneOf, Text, Unlisted};

/// Table, SQL naming the members in the order the TypeScript engine prints them, and the
/// members that are not plain text.
struct Query(&'static str, &'static str, &'static [(&'static str, Kind)]);

const OFFER: Query = Query(
    "offers",
    "SELECT id, dwelling_id AS dwellingId, provider, listing_id AS listingId, url, market,
		price, images, description, posted_at AS postedAt, fetched_at AS fetchedAt
	FROM offers WHERE id = ?",
    &[
        ("market", OneOf("rent buy")),
        ("price", Json),
        ("images", Json),
        ("postedAt", Nullable(&Text)),
    ],
);
const VERSIONS: Query = Query(
    "offer_versions",
    "SELECT version, fetched_at AS fetchedAt, price, payload
	FROM offer_versions WHERE offer_id = ? ORDER BY version",
    &[
        ("version", Number),
        ("price", Json),
        ("payload", Nullable(&Json)),
    ],
);
const DECISION: Query = Query(
    "decisions",
    "SELECT member_id AS memberId, offer_id AS offerId, user_status AS userStatus,
		market_status AS marketStatus
	FROM decisions WHERE member_id = ? AND offer_id = ?",
    &[
        ("userStatus", OneOf(USER_STATUSES)),
        ("marketStatus", Nullable(&OneOf(MARKET_STATUSES))),
    ],
);
const FEED: Query = Query(
    "feed",
    "SELECT member_id AS memberId, offer_id AS offerId, added_at AS addedAt, state
	FROM feed WHERE member_id = ? AND offer_id = ?",
    &[("state", OneOf("to-evaluate accepted"))],
);
const ANALYSES: Query = Query(
    "analyses",
    "SELECT id, member_id AS memberId, offer_id AS offerId, tier, verdict, reason, pros, cons,
		price_assessment AS priceAssessment, red_flags AS redFlags, recommendation, confidence,
		author, created_at AS createdAt
	FROM analyses WHERE member_id = ? AND offer_id = ? ORDER BY created_at",
    &[
        ("tier", OneOf("triage analyse")),
        ("verdict", OneOf("screened shortlist reject hold")),
        ("pros", Json),
        ("cons", Json),
        ("priceAssessment", Nullable(&Text)),
        ("redFlags", Nullable(&Json)),
        ("recommendation", Nullable(&Text)),
        ("confidence", Nullable(&Number)),
        ("author", OneOf("agent user")),
    ],
);
const INTERACTIONS: Query = Query(
    "interactions",
    "SELECT id, member_id AS memberId, offer_id AS offerId, action, reason,
		created_at AS createdAt
	FROM interactions WHERE member_id = ? AND offer_id = ? ORDER BY created_at",
    &[
        (
            "action",
            OneOf("viewed favorited rejected viewing-requested visited shared"),
        ),
        ("reason", Nullable(&Text)),
    ],
);
const VERDICTS: Query = Query(
    "verdicts",
    "SELECT run_id, filter_id AS filterId, outcome, reason
	FROM verdicts WHERE offer_id = ? ORDER BY filter_id",
    &[("run_id", Unlisted), ("outcome", OneOf("pass fail skip"))],
);

pub(super) fn run(args: &ParsedArgs, workspace: &Workspace) -> Result<JsValue, Failure> {
    match args.rest.as_slice() {
        [subcommand, id, ..] if subcommand == "get" => get(workspace.database()?, id),
        _ => Err(Failure::usage("offer get <id>")),
    }
}

fn get(database: &Database, id: &str) -> Result<JsValue, Failure> {
    let (by_offer, by_member) = ([id], [MEMBER, id]);
    let Some(mut offer) = rows(database, &OFFER, by_offer)?.pop() else {
        let message = format!("offer not found: {id}");
        return Err(Failure::new("OFFER_NOT_FOUND", message)
            .hint("run housing-ops queue to list offers")
            .logged("OfferNotFoundError"));
    };
    let versions = list(rows(database, &VERSIONS, by_offer)?);
    offer.set(JsString::from_str("versions"), versions);
    let decision = rows(database, &DECISION, by_member)?.pop();
    let feed = rows(database, &FEED, by_member)?.pop();
    let mut detail = object([
        ("offer", JsValue::Obj(offer)),
        ("analyses", list(rows(database, &ANALYSES, by_member)?)),
        (
            "interactions",
            list(rows(database, &INTERACTIONS, by_member)?),
        ),
        ("verdicts", list(rows(database, &VERDICTS, by_offer)?)),
    ]);
    for (name, found) in [("decision", decision), ("feed", feed)] {
        if let Some(found) = found {
            detail.set(JsString::from_str(name), JsValue::Obj(found));
        }
    }
    Ok(JsValue::Obj(detail))
}

fn rows<const N: usize>(
    database: &Database,
    &Query(table, sql, kinds): &Query,
    params: [&str; N],
) -> Result<Vec<JsObject>, Failure> {
    let found = database.select(sql, params_from_iter(params))?;
    found.iter().map(|row| record(table, row, kinds)).collect()
}

fn list(items: Vec<JsObject>) -> JsValue {
    JsValue::Arr(items.into_iter().map(JsValue::Obj).collect())
}
