"""Make data/records.json for the site from the project's site export (data.json).

    python3 tools/build_records.py <path to data.json> data/records.json 2026-12-10

data.json is written by make_site_data.py in the project folder, from the dataset
iran_human_shields.csv. This script keeps the fields the site shows, stores long texts
that repeat (legal notes, caveats) once, and adds the date of the data.
"""
import json
import sys

src, dst, as_of = sys.argv[1], sys.argv[2], sys.argv[3]
recs = json.load(open(src, encoding="utf-8"))

texts, index = [], {}


def ref(s):
    """Texts that repeat across records are stored once in `texts`; a record holds their position."""
    if not s:
        return None
    if s not in index:
        index[s] = len(texts)
        texts.append(s)
    return index[s]


out = []
for r in recs:
    story = r.get("story") or r.get("description") or ""
    desc = r.get("description") or ""
    rest = story[len(desc):].strip() if story.startswith(desc) else ""
    out.append({
        "id": r["id"],
        "date": r["date"],
        "dp": r.get("date_precision") or "day",
        "period": r.get("period") or "",
        "cat": r["cat_key"],
        "conduct": r.get("conduct") or "",
        "site": r["site"],
        "city": r["city"],
        "prov": r["province"],
        "geo": r.get("geo_precision") or "",
        "unc": r.get("unc"),
        "lat": r.get("lat"),
        "lon": r.get("lon"),
        "desc": desc,
        "more": ref(rest),
        "harm": r.get("harm") or "",
        "actors": r.get("actors") or "",
        "tags": r.get("actor_tags") or [],
        "by": r.get("reported_by") or "",
        "stype": r.get("source_type") or "",
        "verif": r.get("verification") or "",
        "ev": r.get("evidence_strength") or "Limited",
        "evr": r.get("evidence_reason") or "",
        "frame": ref(r.get("framing_note")),
        "legal": ref(r.get("legal_note")),
        "who": r.get("affected_group") or "",
        "who2": r.get("affected_also") or "",
        "kids": r.get("children") or "",
        "whonote": r.get("group_note") or "",
        "struck": r.get("site_struck") or "",
        "cas": r.get("casualties_reported") or "",
        "strike": r.get("strike_note") or "",
        "check": r.get("check_note") if r.get("needs_check") else "",
        "nout": r.get("n_outlets") or 0,
        "src": r.get("sources") or [],
        "corr": r.get("corr") or [],
        "other": r.get("other") or [],
        "ssrc": r.get("strike_src") or [],
        "media": r.get("media") or [],
    })

json.dump({"asOf": as_of, "texts": texts, "records": out}, open(dst, "w", encoding="utf-8"),
          ensure_ascii=False, separators=(",", ":"))
print(len(out), "records,", len(texts), "shared texts ->", dst)
