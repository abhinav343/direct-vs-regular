-- Returns of the two plans and the gap between them.
-- Input : pairs, pair_nav, pair_quality
-- Output: fund_returns  - one row per usable pair, over its whole common life
--         rolling_returns - annualised 1, 3 and 5-year returns at every month
--
-- gap = direct return - regular return, in percentage points per year.
-- Because both plans hold the same portfolio, the gap is (almost exactly)
-- the difference in expense ratios: what the regular investor pays the
-- distributor each year.

create or replace table fund_returns as
with ends as (
    select
        n.pair_id,
        q.first_month,
        q.last_month,
        q.n_months,
        max(n.nav_direct)  filter (where n.month = q.first_month) as d0,
        max(n.nav_regular) filter (where n.month = q.first_month) as r0,
        max(n.nav_direct)  filter (where n.month = q.last_month)  as d1,
        max(n.nav_regular) filter (where n.month = q.last_month)  as r1
    from pair_nav n
    join pair_quality q using (pair_id)
    where q.usable
    group by all
)
select
    p.pair_id,
    p.amc,
    p.scheme_name,
    p.asset_class,
    p.sub_category,
    e.first_month,
    e.last_month,
    date_diff('month', e.first_month, e.last_month) / 12.0             as years,
    power(e.d1 / e.d0, 12.0 / date_diff('month', e.first_month, e.last_month)) - 1 as cagr_direct,
    power(e.r1 / e.r0, 12.0 / date_diff('month', e.first_month, e.last_month)) - 1 as cagr_regular,
    (power(e.d1 / e.d0, 12.0 / date_diff('month', e.first_month, e.last_month))
     - power(e.r1 / e.r0, 12.0 / date_diff('month', e.first_month, e.last_month))) * 100 as gap_pp
from ends e
join pairs p using (pair_id)
where date_diff('month', e.first_month, e.last_month) >= 36;   -- at least 3 years

create or replace table rolling_returns as
select
    a.pair_id,
    h.years                                                         as horizon,
    a.month,
    power(a.nav_direct  / b.nav_direct,  1.0 / h.years) - 1          as ret_direct,
    power(a.nav_regular / b.nav_regular, 1.0 / h.years) - 1          as ret_regular,
    (power(a.nav_direct  / b.nav_direct,  1.0 / h.years)
     - power(a.nav_regular / b.nav_regular, 1.0 / h.years)) * 100    as gap_pp
from pair_nav a
cross join (values (1), (3), (5)) h(years)
join pair_nav b
  on  b.pair_id = a.pair_id
  and b.month   = a.month - to_months(12 * h.years)
join pair_quality q on q.pair_id = a.pair_id and q.usable;
