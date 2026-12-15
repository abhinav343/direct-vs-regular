"""Download AMFI data: the current scheme list and one NAV snapshot per month.

Each month we request the last seven calendar days and later keep each
scheme's latest NAV in that window, so holidays and weekends do not leave
gaps. Raw responses are cached (gzipped) under data/raw/ so a rerun only
fetches what is missing.

    python -m dvr.fetch            # Jan 2013 to last complete month
"""
from __future__ import annotations

import argparse
import calendar
import gzip
import time
import urllib.request
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from .parse import parse_nav_history, parse_scheme_list

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"

SCHEME_LIST_URL = "https://portal.amfiindia.com/spages/NAVAll.txt"
HISTORY_URL = "https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt={a}&todt={b}"
START = date(2013, 1, 1)  # direct plans were introduced on 1 Jan 2013


def _get(url: str, tries: int = 4) -> str:
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "direct-vs-regular/1.0"})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read().decode("utf-8", errors="replace")
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("unreachable")


def _cached(name: str, url: str, refresh: bool = False) -> str:
    path = RAW / f"{name}.txt.gz"
    if path.exists() and not refresh:
        return gzip.decompress(path.read_bytes()).decode("utf-8")
    text = _get(url)
    RAW.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(text.encode("utf-8")))
    return text


def month_windows(start: date, end: date) -> list[tuple[date, date]]:
    """Last-seven-days window of every month from start's month to end's month."""
    out = []
    y, m = start.year, start.month
    while (y, m) <= (end.year, end.month):
        last = date(y, m, calendar.monthrange(y, m)[1])
        out.append((last - timedelta(days=6), last))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def fmt(d: date) -> str:
    return d.strftime("%d-%b-%Y")


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--end", help="last month to fetch, YYYY-MM (default: last complete month)")
    ap.add_argument("--refresh-list", action="store_true", help="re-download the scheme list")
    args = ap.parse_args(argv)

    today = date.today()
    if args.end:
        y, m = map(int, args.end.split("-"))
        end = date(y, m, 1)
    else:
        end = today.replace(day=1) - timedelta(days=1)

    schemes = pd.DataFrame(parse_scheme_list(_cached("NAVAll", SCHEME_LIST_URL, args.refresh_list)))
    PROCESSED.mkdir(parents=True, exist_ok=True)
    schemes.to_csv(PROCESSED / "schemes.csv", index=False)
    growth = schemes[schemes["option"].str.contains("growth", case=False)]
    codes = set(growth["scheme_code"])
    print(f"{len(schemes)} open-ended schemes, {len(codes)} growth-option codes")

    frames = []
    windows = month_windows(START, end)
    for i, (a, b) in enumerate(windows, 1):
        text = _cached(f"nav_{b:%Y_%m}", HISTORY_URL.format(a=fmt(a), b=fmt(b)))
        rows = pd.DataFrame(parse_nav_history(text, codes))
        if rows.empty:
            print(f"[{i}/{len(windows)}] {b:%Y-%m}: no rows")
            continue
        last = rows.sort_values("nav_date").groupby("scheme_code").tail(1)
        last["month"] = pd.Timestamp(b.year, b.month, 1)
        frames.append(last)
        print(f"[{i}/{len(windows)}] {b:%Y-%m}: {len(last)} schemes")

    nav = pd.concat(frames, ignore_index=True)
    nav["nav_date"] = pd.to_datetime(nav["nav_date"])
    nav = nav[["scheme_code", "month", "nav_date", "nav"]].sort_values(["scheme_code", "month"])
    nav.to_parquet(PROCESSED / "nav_month_end.parquet", index=False)
    print(f"wrote {len(nav)} month-end NAVs to {PROCESSED / 'nav_month_end.parquet'}")


if __name__ == "__main__":
    main()
