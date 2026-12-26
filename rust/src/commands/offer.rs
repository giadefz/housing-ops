//! `offer get <id>`: an offer and everything recorded against it. Members keep the order
//! of the objects built in `storage/sqlite` and `offer.service.ts`.

use rusqlite::params_from_iter;

use super::{MARKET_STATUSES, USER_STATUSES};
use crate::cli::{Failure, ParsedArgs, object};
use crate::jsval::{JsObject, JsString, JsValue};
use crate::store::{Column, Database, Kind, MEMBER, Workspace, record};

use Kind::{Json, Nullable, Number, OneOf, Text};

const OFFER: &[Column] = &[
    ("id", "id", Text),
    ("dwelling_id", "dwellingId", Text),
    ("provider", "provider", Text),
    ("listing_id", "listingId", Text),
    ("url", "url", Text),
    ("market", "market", OneOf(&["rent", "buy"])),
    ("price", "price", Json),
    ("images", "images", Json),
    ("description", "description", Text),
    ("posted_at", "postedAt", Nullable(&Text)),
    ("fetched_at", "fetchedAt", Text),
];
const VERSION: &[Column] = &[
    ("offer_id", "", Text),
    ("version", "version", Number),
    ("fetched_at", "fetchedAt", Text),
    ("price", "price", Json),
    ("payload", "payload", Nullable(&Json)),
];
const DECISION: &[Column] = &[
    ("member_id", "memberId", Text),
    ("offer_id", "offerId", Text),
    ("user_status", "userStatus", OneOf(&USER_STATUSES)),
    (
        "market_status",
        "marketStatus",
        Nullable(&OneOf(&MARKET_STATUSES)),
    ),
];
const FEED: &[Column] = &[
    ("member_id", "memberId", Text),
    ("offer_id", "offerId", Text),
    ("added_at", "addedAt", Text),
    ("state", "state", OneOf(&["to-evaluate", "accepted"])),
];
const ANALYSIS: &[Column] = &[
    ("id", "id", Text),
    ("member_id", "memberId", Text),
    ("offer_id", "offerId", Text),
    ("tier", "tier", OneOf(&["triage", "analyse"])),
    (
        "verdict",
        "verdict",
        OneOf(&["screened", "shortlist", "reject", "hold"]),
    ),
    ("reason", "reason", Text),
    ("pros", "pros", Json),
    ("cons", "cons", Json),
    ("price_assessment", "priceAssessment", Nullable(&Text)),
    ("red_flags", "redFlags", Nullable(&Json)),
    ("recommendation", "recommendation", Nullable(&Text)),
    ("confidence", "confidence", Nullable(&Number)),
    ("author", "author", OneOf(&["agent", "user"])),
    ("created_at", "createdAt", Text),
];
const INTERACTION: &[Column] = &[
    ("id", "id", Text),
    ("member_id", "memberId", Text),
    ("offer_id", "offerId", Text),
    (
        "action",
        "action",
        OneOf(&[
            "viewed",
            "favorited",
            "rejected",
            "viewing-requested",
            "visited",
            "shared",
        ]),
    ),
    ("reason", "reason", Nullable(&Text)),
    ("created_at", "createdAt", Text),
];
const VERDICT: &[Column] = &[
    ("run_id", "", Text),
    ("offer_id", "", Text),
    ("filter_id", "filterId", Text),
    ("outcome", "outcome", OneOf(&["pass", "fail", "skip"])),
    ("reason", "reason", Text),
];

pub(super) fn run(args: &ParsedArgs, workspace: &Workspace) -> Result<JsValue, Failure> {
    let [subcommand, id, ..] = args.rest.as_slice() else {
        return Err(Failure::usage("offer get <id>"));
    };
    if subcommand != "get" {
        return Err(Failure::usage("offer get <id>"));
    }
    get(workspace.database()?, id)
}

fn get(database: &Database, id: &str) -> Result<JsValue, Failure> {
    let of_offer = [id];
    let of_member = [MEMBER, id];
    let sql = "SELECT * FROM offers WHERE id = ?";
    let Some(mut offer) = rows(database, sql, of_offer, "offers", OFFER)?.pop() else {
        return Err(
            Failure::new("OFFER_NOT_FOUND", format!("offer not found: {id}"))
                .hint("run housing-ops queue to list offers")
                .logged("OfferNotFoundError"),
        );
    };
    let sql = "SELECT * FROM offer_versions WHERE offer_id = ? ORDER BY version";
    let versions = rows(database, sql, of_offer, "offer_versions", VERSION)?;
    offer.set(JsString::from_str("versions"), list(versions));

    let sql = "SELECT * FROM decisions WHERE member_id = ? AND offer_id = ?";
    let decision = rows(database, sql, of_member, "decisions", DECISION)?.pop();
    let sql = "SELECT member_id, offer_id, added_at, state FROM feed
		WHERE member_id = ? AND offer_id = ?";
    let feed = rows(database, sql, of_member, "feed", FEED)?.pop();
    let sql = "SELECT * FROM analyses WHERE member_id = ? AND offer_id = ? ORDER BY created_at";
    let analyses = rows(database, sql, of_member, "analyses", ANALYSIS)?;
    let sql = "SELECT * FROM interactions WHERE member_id = ? AND offer_id = ? ORDER BY created_at";
    let interactions = rows(database, sql, of_member, "interactions", INTERACTION)?;
    let sql = "SELECT * FROM verdicts WHERE offer_id = ? ORDER BY filter_id";
    let verdicts = rows(database, sql, of_offer, "verdicts", VERDICT)?;

    let mut detail = object([
        ("offer", JsValue::Obj(offer)),
        ("analyses", list(analyses)),
        ("interactions", list(interactions)),
        ("verdicts", list(verdicts)),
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
    sql: &str,
    params: [&str; N],
    table: &str,
    columns: &[Column],
) -> Result<Vec<JsObject>, Failure> {
    let found = database.select(sql, params_from_iter(params))?;
    let read = |row| {
        let mut out = JsObject::new();
        record(&mut out, table, row, columns)?;
        Ok(out)
    };
    found.iter().map(read).collect()
}

fn list(items: Vec<JsObject>) -> JsValue {
    JsValue::Arr(items.into_iter().map(JsValue::Obj).collect())
}
