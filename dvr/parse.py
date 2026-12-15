"""Parsers for the two text formats AMFI publishes.

Both files are semicolon-separated, with section headers (scheme category,
fund house) on their own lines between the data rows.
"""
from __future__ import annotations

import re
from datetime import datetime

CATEGORY_RE = re.compile(r"^(Open|Close|Interval)[ -]?Ended Schemes\s*\((.*)\)\s*$", re.I)

SCHEME_COLUMNS = ["scheme_code", "amc", "category", "scheme_name", "plan", "option"]
NAV_COLUMNS = ["scheme_code", "nav", "nav_date"]


def _clean(s: str) -> str:
    return " ".join(s.replace("’", "'").split())


def parse_category(line: str) -> tuple[str, str] | None:
    """'Open Ended Schemes(Equity Scheme - Large Cap Fund)' -> ('Open Ended', 'Equity Scheme - Large Cap Fund')."""
    m = CATEGORY_RE.match(line.strip())
    if not m:
        return None
    return f"{m.group(1).title()} Ended", _clean(m.group(2))


def parse_scheme_list(text: str) -> list[dict]:
    """Parse NAVAll.txt (current NAV of every scheme) into a scheme master list.

    Header: Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;
            Scheme Name;Plan;Option;Net Asset Value;Date
    Only open-ended schemes are kept.
    """
    rows: list[dict] = []
    category = amc = None
    open_ended = False
    for raw in text.splitlines()[1:]:
        line = raw.strip()
        if not line:
            continue
        cat = parse_category(line)
        if cat:
            open_ended = cat[0] == "Open Ended"
            category = cat[1]
            amc = None
            continue
        parts = line.split(";")
        if len(parts) < 8:
            amc = _clean(line)
            continue
        if not open_ended or not parts[0].strip().isdigit():
            continue
        rows.append(
            {
                "scheme_code": int(parts[0]),
                "amc": amc,
                "category": category,
                "scheme_name": _clean(parts[3]),
                "plan": _clean(parts[4]),
                "option": _clean(parts[5]),
            }
        )
    return rows


def parse_nav_history(text: str, codes: set[int] | None = None) -> list[dict]:
    """Parse a DownloadNAVHistoryReport response into (code, nav, date) rows.

    Header: Scheme Code;Scheme Name;Plan;Option;ISIN Div Payout/ISIN Growth;
            ISIN Div Reinvestment;Net Asset Value;Date
    Rows with a missing, zero or non-numeric NAV are dropped.
    """
    out: list[dict] = []
    for line in text.splitlines()[1:]:
        parts = line.split(";")
        if len(parts) != 8 or not parts[0].strip().isdigit():
            continue
        code = int(parts[0])
        if codes is not None and code not in codes:
            continue
        try:
            nav = float(parts[6])
            day = datetime.strptime(parts[7].strip(), "%d-%b-%Y").date()
        except ValueError:
            continue
        if nav <= 0:
            continue
        out.append({"scheme_code": code, "nav": nav, "nav_date": day})
    return out
