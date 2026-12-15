# Direct vs Regular

[![tests](https://github.com/abhinav343/direct-vs-regular/actions/workflows/tests.yml/badge.svg)](https://github.com/abhinav343/direct-vs-regular/actions/workflows/tests.yml)

**What does the distributor commission cost Indian mutual fund investors?**
Live dashboard: <https://abhinav343.github.io/direct-vs-regular/>

Every Indian mutual fund is sold as a *direct plan* (bought from the fund house)
and a *regular plan* (bought through a distributor, whose commission is built
into the expense ratio). Both plans hold the same portfolio, so the difference
between their returns isolates the cost of the commission. This project pairs
the two plans of 1,129 funds from 41 fund houses using AMFI month-end NAVs from
January 2013 to November 2026, and measures that cost in percentage points a
year and in rupees on a monthly SIP.

## Findings

Data to November 2026. "Gap" = direct-plan annual return minus regular-plan
annual return, over each fund's paired history (at least 3 years).

| Kind of fund | Funds | Median gap (pp/yr) | Middle half of funds (pp) | Median direct return (%/yr) |
|---|---:|---:|---|---:|
| Solution oriented | 36 | 1.39 | 0.95 to 1.61 | 11.84 |
| Equity | 404 | 1.32 | 1.01 to 1.67 | 15.87 |
| Hybrid | 136 | 1.11 | 0.78 to 1.47 | 10.20 |
| Fund of funds | 115 | 0.53 | 0.41 to 0.85 | 10.78 |
| Debt | 277 | 0.46 | 0.17 to 0.74 | 7.00 |
| Index | 161 | 0.46 | 0.22 to 0.66 | 10.95 |

1. **A 10-year SIP of ₹10,000 a month in the median equity fund ended
   ₹1,59,504 lower in the regular plan**: 5.9% of the direct plan's value, on
   ₹12 lakh invested (217 funds with a full 10 years of prices). Over 5 years
   the median shortfall is 3.0%. The cost compounds, so it grows faster than
   the amount invested.
2. **Active equity costs most, cash-like debt least.** Multi cap (1.55 pp),
   small cap (1.50) and focused (1.45) equity funds have the widest median
   gaps; liquid (0.11) and overnight (0.10) debt funds the narrowest.
3. **Debt investors lose fewer rupees but a similar slice of their return.**
   The median debt gap of 0.46 pp is about 6.6% of the median direct-plan
   debt return (7.0%); for equity, 1.32 pp is about 8.3% of 15.9%.
4. **The equity gap has not shrunk.** For the 180 equity funds priced since
   January 2013, the median gap over trailing three-year windows was 0.96 pp
   in the three years to December 2016 and 1.11 pp to December 2025. The
   all-funds line on the dashboard rises further, from 0.86 pp (January 2016)
   to 1.29 pp (November 2026), partly because newer funds enter the sample.
5. **No regular plan beat its direct twin.** None of the 1,129 pairs has a
   negative gap; four (BHARAT Bond fund-of-funds) have a gap of zero. This is
   what "same portfolio, higher fee" predicts, and it doubles as a check
   that the pairing is right.

## How it works

```
AMFI NAVAll.txt  ──►  dvr/fetch.py  ──►  data/processed/schemes.csv
AMFI NAV history ──►  (one week per         nav_month_end.parquet
                       month, cached)              │
                                                   ▼
                       dvr/build.py runs sql/*.sql in DuckDB
                                                   │
                                                   ▼
                       docs/data/*.json  ──►  docs/ (static dashboard, GitHub Pages)
```

All analysis is SQL, in order (DuckDB is pinned so CI can rebuild the dashboard data byte for byte):

| File | What it does |
|---|---|
| [`01_schemes.sql`](sql/01_schemes.sql) | Cleans the scheme list; maps AMFI's two category vocabularies to asset classes; keeps only plain-growth options |
| [`02_pairs.sql`](sql/02_pairs.sql) | Matches each direct plan to its regular twin (exactly one of each, same fund house and name); reports what was dropped and why |
| [`03_pair_nav.sql`](sql/03_pair_nav.sql) | Builds the monthly panel of both NAVs; screens out pairs whose NAV ratio jumps (data errors) or has missing months |
| [`04_returns.sql`](sql/04_returns.sql) | Annualised returns over each pair's life; rolling 1, 3 and 5-year returns |
| [`05_sip.sql`](sql/05_sip.sql) | ₹10,000 monthly SIP over 5 and 10 years, with running unit balances (window functions) |
| [`06_summary.sql`](sql/06_summary.sql) | Medians and quartiles by asset class, category and fund house; coverage funnel |
| [`07_exports.sql`](sql/07_exports.sql) | Shapes the tables the dashboard reads |

Coverage (from `docs/data/coverage.json`):

| Step | Count |
|---|---:|
| Schemes with plain-growth direct or regular plans | 1,821 |
| Paired one direct to one regular | 1,720 |
| Clean, gap-free prices to Nov 2026 | 1,678 |
| At least 3 years of paired prices (analysed) | 1,129 |
| Full 10-year SIP history | 532 |

## Limits

- **Survivorship.** Pairs come from today's scheme list, so funds that closed
  or merged earlier are missing. Both plans of a closed fund vanish together,
  so this biases returns more than it biases the gap.
- **Month-end prices.** SIPs are bought at month-end NAVs; a real SIP date
  shifts values slightly but not the direct-regular difference.
- **Category names.** AMFI's list mixes two category vocabularies. Names that
  clearly match are merged (`sub_category_map` in `01_schemes.sql`); debt
  duration names are kept apart because their definitions differ.
- **Cost, not value.** A distributor may give advice worth its price to some
  investors. This measures what the advice costs, not whether it was worth it.
- Not investment advice.

## Run it

```bash
pip install -r requirements-dev.txt
pytest -q                  # parsers and SQL models on synthetic data with known answers
python -m dvr.fetch        # downloads AMFI data (about 170 requests, cached in data/raw/)
python -m dvr.build        # runs the SQL and writes docs/data/*.json
python -m http.server --directory docs 8000
```

The processed month-end NAVs are committed (`data/processed/`, about 3 MB), so
`python -m dvr.build` reproduces every number above without downloading
anything. CI reruns the build and fails if the dashboard data would change.

## Data

NAVs and the scheme list are from the [Association of Mutual Funds in India
(AMFI)](https://www.amfiindia.com/net-asset-value), which publishes them for
public use.

## License

MIT
