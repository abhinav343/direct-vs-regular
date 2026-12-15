from datetime import date

from dvr.fetch import month_windows
from dvr.parse import parse_category, parse_nav_history, parse_scheme_list

NAVALL = """Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date

Open Ended Schemes(Equity Scheme - Large Cap Fund)

Axis Mutual Fund

120465;INF846K01DP8;-;Axis Large Cap Fund;Direct Plan;Growth;66.12;14-Dec-2026
112277;INF846K01164;-;Axis Large Cap Fund;Regular Plan;Growth;58.40;14-Dec-2026

Close Ended Schemes(Income)

Axis Mutual Fund

999999;X;-;Axis Fixed Term Plan;Direct Plan;Growth;11.0;14-Dec-2026
"""

HISTORY = """Scheme Code;Scheme Name;Plan;Option;ISIN Div Payout/ISIN Growth;ISIN Div Reinvestment;Net Asset Value;Date

Open Ended Schemes ( Money Market )

Axis Mutual Fund
120465;Axis Large Cap Fund;Direct Plan;Growth;;;60.5;29-Jan-2024
120465;Axis Large Cap Fund;Direct Plan;Growth;;;61.0;31-Jan-2024
112277;Axis Large Cap Fund;Regular Plan;Growth;;;N.A.;31-Jan-2024
555;Other;;;;;0.0000;31-Jan-2024
"""


def test_parse_category():
    assert parse_category("Open Ended Schemes(Equity Scheme - Large Cap Fund)") == (
        "Open Ended", "Equity Scheme - Large Cap Fund")
    assert parse_category("Axis Mutual Fund") is None


def test_scheme_list_keeps_open_ended_only():
    rows = parse_scheme_list(NAVALL)
    assert [r["scheme_code"] for r in rows] == [120465, 112277]
    assert rows[0]["amc"] == "Axis Mutual Fund"
    assert rows[0]["category"] == "Equity Scheme - Large Cap Fund"
    assert rows[1]["plan"] == "Regular Plan"


def test_history_drops_bad_navs_and_filters_codes():
    rows = parse_nav_history(HISTORY)
    assert [(r["scheme_code"], r["nav"]) for r in rows] == [(120465, 60.5), (120465, 61.0)]
    assert rows[1]["nav_date"] == date(2024, 1, 31)
    assert parse_nav_history(HISTORY, codes={1}) == []


def test_month_windows():
    w = month_windows(date(2024, 1, 1), date(2024, 3, 1))
    assert w == [(date(2024, 1, 25), date(2024, 1, 31)),
                 (date(2024, 2, 23), date(2024, 2, 29)),
                 (date(2024, 3, 25), date(2024, 3, 31))]
