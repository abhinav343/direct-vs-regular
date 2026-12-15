"""Run the SQL models on a small synthetic dataset with known answers."""
from __future__ import annotations

from datetime import date

import pandas as pd
import pytest

from dvr.build import connect, run_models

END = date(2026, 11, 1)
N_MONTHS = 130
G_DIRECT = 0.01            # direct plan grows 1% a month
FEE_MONTHLY = 0.001        # regular plan loses an extra 0.1% a month


def months(n: int, end: date = END) -> list[pd.Timestamp]:
    return list(pd.date_range(end=pd.Timestamp(end), periods=n, freq="MS"))


def scheme(code, name, plan, option="Growth", amc="Alpha Mutual Fund",
           category="Equity Scheme - Large Cap Fund"):
    return dict(scheme_code=code, amc=amc, category=category, scheme_name=name,
                plan=plan, option=option)


@pytest.fixture(scope="module")
def con():
    schemes = pd.DataFrame([
        scheme(1, "Alpha Large Cap Fund", "Direct Plan"),
        scheme(2, "Alpha Large Cap Fund", "Regular Plan", "Growth Option"),
        scheme(3, "Alpha Large Cap Fund", "Direct Plan", "IDCW"),
        # two direct growth codes -> ambiguous, must be dropped
        scheme(10, "Alpha Kids Fund", "Direct Plan"),
        scheme(11, "Alpha Kids Fund", "Direct Plan"),
        scheme(12, "Alpha Kids Fund", "Regular Plan"),
        # ETF -> excluded
        scheme(20, "Alpha Nifty ETF", "Direct Plan", category="Other Scheme - Other ETFs"),
        scheme(21, "Alpha Nifty ETF", "Regular Plan", category="Other Scheme - Other ETFs"),
        # glitch: one bad regular NAV -> priced but not usable
        scheme(30, "Alpha Debt Fund", "Direct Plan", category="Debt Scheme - Short Duration Fund"),
        scheme(31, "Alpha Debt Fund", "Regular Plan", category="Debt Scheme - Short Duration Fund"),
        # unclaimed-amount plan is not a plain growth option
        scheme(40, "Alpha Liquid Fund", "Direct Plan", "Unclaimed IDCW Plan - Growth",
               category="Debt Scheme - Liquid Fund"),
        scheme(41, "Alpha Liquid Fund", "Regular Plan", "Growth",
               category="Debt Scheme - Liquid Fund"),
    ])
    rows = []
    ms = months(N_MONTHS)
    for i, m in enumerate(ms):
        d = 10 * (1 + G_DIRECT) ** i
        r = 10 * ((1 + G_DIRECT) * (1 - FEE_MONTHLY)) ** i
        rows += [(1, m, m, d), (2, m, m, r)]
        rows += [(30, m, m, d), (31, m, m, r * (1.10 if i == 50 else 1.0))]
    for code in (10, 11, 12, 20, 21, 40, 41):
        rows += [(code, m, m, 10.0) for m in ms]
    nav = pd.DataFrame(rows, columns=["scheme_code", "month", "nav_date", "nav"])

    c = connect()
    c.register("schemes_df", schemes)
    c.register("nav_df", nav)
    c.execute("create table raw_schemes as select * from schemes_df")
    c.execute("create table raw_nav as select scheme_code::integer scheme_code, "
              "month::date as month, nav_date::date as nav_date, nav from nav_df")
    run_models(c)
    return c


def one(con, sql):
    return con.execute(sql).fetchone()


def test_option_kind_keeps_only_plain_growth(con):
    kinds = dict(con.execute("select scheme_code, option_kind from schemes").fetchall())
    assert kinds[1] == kinds[2] == "growth"
    assert kinds[3] == "other"          # IDCW
    assert kinds[40] == "other"         # unclaimed-amount plan


def test_asset_class_and_subcategory(con):
    cls, sub = one(con, "select asset_class, sub_category from schemes where scheme_code = 1")
    assert (cls, sub) == ("Equity", "Large Cap")
    assert one(con, "select asset_class from schemes where scheme_code = 20")[0] == "ETF"
    assert one(con, "select asset_class from schemes where scheme_code = 30")[0] == "Debt"


def test_pairing_drops_ambiguous_etf_and_unpaired(con):
    pairs = con.execute("select scheme_name, direct_code, regular_code from pairs order by 1").fetchall()
    assert pairs == [("Alpha Debt Fund", 30, 31), ("Alpha Large Cap Fund", 1, 2)]
    status = dict(con.execute("select scheme_name, status from pairing_report").fetchall())
    assert status["Alpha Kids Fund"] == "ambiguous"
    assert status["Alpha Liquid Fund"] == "one plan only"


def test_quality_screen_flags_one_sided_jump(con):
    q = dict(con.execute(
        "select p.scheme_name, q.usable from pair_quality q join pairs p using (pair_id)").fetchall())
    assert q == {"Alpha Large Cap Fund": True, "Alpha Debt Fund": False}


def test_lifetime_gap_matches_formula(con):
    cagr_d, cagr_r, gap, years = one(
        con, "select cagr_direct, cagr_regular, gap_pp, years from fund_returns")
    exp_d = (1 + G_DIRECT) ** 12 - 1
    exp_r = ((1 + G_DIRECT) * (1 - FEE_MONTHLY)) ** 12 - 1
    assert cagr_d == pytest.approx(exp_d, rel=1e-9)
    assert cagr_r == pytest.approx(exp_r, rel=1e-9)
    assert gap == pytest.approx((exp_d - exp_r) * 100, rel=1e-9)
    assert years == pytest.approx((N_MONTHS - 1) / 12)


def test_rolling_returns_constant_for_steady_growth(con):
    lo, hi, n = one(con, "select min(gap_pp), max(gap_pp), count(*) from rolling_returns where horizon = 3")
    assert lo == pytest.approx(hi)
    assert n == N_MONTHS - 36


def test_sip_values_match_hand_calculation(con):
    for horizon in (5, 10):
        k = 12 * horizon
        start = N_MONTHS - k
        navs_d = [10 * (1 + G_DIRECT) ** i for i in range(start, N_MONTHS)]
        navs_r = [10 * ((1 + G_DIRECT) * (1 - FEE_MONTHLY)) ** i for i in range(start, N_MONTHS)]
        exp_d = sum(10000 / n for n in navs_d) * navs_d[-1]
        exp_r = sum(10000 / n for n in navs_r) * navs_r[-1]
        inv, vd, vr, short = one(con, f"select invested, value_direct, value_regular, shortfall "
                                      f"from sip_results where horizon = {horizon}")
        assert inv == 10000 * k
        assert vd == pytest.approx(exp_d)
        assert vr == pytest.approx(exp_r)
        assert short == pytest.approx(exp_d - exp_r)
        assert short > 0


def test_exports_exist_and_have_rows(con):
    for t in ("export_funds", "export_by_class", "export_sip_by_class", "export_coverage", "export_meta"):
        assert one(con, f"select count(*) from {t}")[0] > 0
    path = one(con, "select path from export_funds")[0]
    assert path[0] == 100 and path[-1] < 100
