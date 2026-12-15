-- Tables written to docs/data/*.json for the dashboard (one file per table,
-- named without the 'export_' prefix). Values are rounded here so the
-- files stay small.

create or replace table export_coverage as select * from coverage;

create or replace table export_by_class as
select asset_class, funds,
       round(median_gap_pp, 2) as median_gap_pp,
       round(p25_gap_pp, 2)    as p25_gap_pp,
       round(p75_gap_pp, 2)    as p75_gap_pp,
       round(median_cagr_direct, 2)  as median_cagr_direct,
       round(median_cagr_regular, 2) as median_cagr_regular
from summary_by_class;

create or replace table export_by_subcategory as
select asset_class, sub_category, funds,
       round(median_gap_pp, 2) as median_gap_pp,
       round(p25_gap_pp, 2)    as p25_gap_pp,
       round(p75_gap_pp, 2)    as p75_gap_pp
from summary_by_subcategory;

create or replace table export_by_amc as
select amc, asset_class, funds, round(median_gap_pp, 2) as median_gap_pp, rank_in_class
from summary_by_amc
order by asset_class, rank_in_class;

create or replace table export_sip_by_class as
select asset_class, horizon, funds, invested,
       round(median_value_direct)  as median_value_direct,
       round(median_value_regular) as median_value_regular,
       round(median_shortfall)     as median_shortfall,
       round(median_shortfall_pct, 2) as median_shortfall_pct
from sip_by_class;

create or replace table export_sip_path as
select asset_class, horizon, strftime(month, '%Y-%m') as month, invested,
       round(median_value_direct)  as direct,
       round(median_value_regular) as regular
from sip_path_by_class
where asset_class in ('Equity', 'Debt', 'Hybrid', 'Index');

create or replace table export_histogram as
select asset_class, round(bin_pp, 1) as bin_pp, funds from gap_histogram;

-- rolling 3-year gap: median across funds each month, by asset class
create or replace table export_rolling as
select p.asset_class, strftime(r.month, '%Y-%m') as month,
       count(*) as funds,
       round(median(r.gap_pp), 3) as median_gap_pp
from rolling_returns r
join pairs p using (pair_id)
where r.horizon = 3 and p.asset_class in ('Equity', 'Debt', 'Hybrid', 'Index')
group by all
having count(*) >= 10
order by 1, 2;

-- one row per analysed fund for the look-up page
create or replace table export_funds as
select
    f.pair_id                         as id,
    f.scheme_name                     as name,
    f.amc,
    f.asset_class                     as cls,
    f.sub_category                    as sub,
    strftime(f.first_month, '%Y-%m')  as since,
    round(f.years, 1)                 as years,
    round(f.cagr_direct * 100, 2)     as cagr_d,
    round(f.cagr_regular * 100, 2)    as cagr_r,
    round(f.gap_pp, 2)                as gap,
    round(s5.shortfall)               as sip5_short,
    round(s5.value_direct)            as sip5_d,
    round(s10.shortfall)              as sip10_short,
    round(s10.value_direct)           as sip10_d,
    -- regular plan's value per Rs 100 in the direct plan, every quarter
    (select list(round(100 * n.ratio / n0.ratio, 2) order by n.month)
       from pair_nav n
       join pair_nav n0 on n0.pair_id = n.pair_id and n0.month = f.first_month
      where n.pair_id = f.pair_id
        and (month(n.month) % 3 = 0 or n.month in (f.first_month, f.last_month))) as path
from fund_returns f
left join sip_results s5  on s5.pair_id  = f.pair_id and s5.horizon  = 5
left join sip_results s10 on s10.pair_id = f.pair_id and s10.horizon = 10
order by f.amc, f.scheme_name;

create or replace table export_meta as
select
    strftime(min(month), '%Y-%m') as first_month,
    strftime(max(month), '%Y-%m') as last_month,
    (select count(*) from fund_returns) as funds,
    (select count(distinct amc) from fund_returns) as amcs
from raw_nav;
