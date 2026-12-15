-- What a monthly SIP of Rs 10,000 would be worth today in each plan.
-- Input : pairs, pair_nav, pair_quality
-- Output: sip_paths   - running value of the SIP, month by month
--         sip_results - final values and the regular plan's shortfall
--
-- One instalment is bought at each month-end NAV; the last instalment is in
-- the final month. Horizons: 5 and 10 years (60 and 120 instalments).
-- A fund enters a horizon only if both plans are priced at every one of
-- those month-ends.

create or replace table sip_paths as
with last as (select max(month) as m from raw_nav),
horizons as (
    select h.years, l.m - to_months(12 * h.years - 1) as start_month, l.m as end_month
    from (values (5), (10)) h(years), last l
),
eligible as (
    select q.pair_id, h.years, h.start_month, h.end_month
    from pair_quality q
    cross join horizons h
    where q.usable and q.first_month <= h.start_month
),
units as (
    select
        e.pair_id,
        e.years                          as horizon,
        n.month,
        n.nav_direct,
        n.nav_regular,
        row_number() over w              as instalment,
        sum(10000 / n.nav_direct)  over w as units_direct,
        sum(10000 / n.nav_regular) over w as units_regular
    from eligible e
    join pair_nav n
      on n.pair_id = e.pair_id
     and n.month between e.start_month and e.end_month
    window w as (partition by e.pair_id, e.years order by n.month
                 rows between unbounded preceding and current row)
)
select
    pair_id,
    horizon,
    month,
    instalment,
    instalment * 10000              as invested,
    units_direct  * nav_direct      as value_direct,
    units_regular * nav_regular     as value_regular
from units;

create or replace table sip_results as
select
    s.pair_id,
    p.amc,
    p.scheme_name,
    p.asset_class,
    p.sub_category,
    s.horizon,
    s.invested,
    s.value_direct,
    s.value_regular,
    s.value_direct - s.value_regular                       as shortfall,
    (s.value_direct - s.value_regular) / s.value_direct    as shortfall_share
from sip_paths s
join pairs p using (pair_id)
where s.instalment = 12 * s.horizon;
