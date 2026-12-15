-- Summaries that feed the dashboard.
-- Input : fund_returns, rolling_returns, sip_results, sip_paths, pairs,
--         pairing_report, pair_quality
-- Output: summary_by_class, summary_by_subcategory, summary_by_amc,
--         sip_by_class, sip_path_by_class, gap_histogram, coverage

create or replace table summary_by_class as
select
    asset_class,
    count(*)                                   as funds,
    median(gap_pp)                             as median_gap_pp,
    quantile_cont(gap_pp, 0.25)                as p25_gap_pp,
    quantile_cont(gap_pp, 0.75)                as p75_gap_pp,
    median(cagr_direct) * 100                  as median_cagr_direct,
    median(cagr_regular) * 100                 as median_cagr_regular
from fund_returns
group by asset_class
order by median_gap_pp desc;

create or replace table summary_by_subcategory as
select
    asset_class,
    sub_category,
    count(*)                                   as funds,
    median(gap_pp)                             as median_gap_pp,
    quantile_cont(gap_pp, 0.25)                as p25_gap_pp,
    quantile_cont(gap_pp, 0.75)                as p75_gap_pp
from fund_returns
group by all
having count(*) >= 5
order by median_gap_pp desc;

-- fund houses with at least 10 analysable funds, ranked within asset class
create or replace table summary_by_amc as
select
    amc,
    asset_class,
    count(*)                                   as funds,
    median(gap_pp)                             as median_gap_pp,
    rank() over (partition by asset_class order by median(gap_pp) desc) as rank_in_class
from fund_returns
where asset_class in ('Equity', 'Debt', 'Hybrid')
group by amc, asset_class
having count(*) >= 5;

create or replace table sip_by_class as
select
    asset_class,
    horizon,
    count(*)                                   as funds,
    max(invested)                              as invested,
    median(value_direct)                       as median_value_direct,
    median(value_regular)                      as median_value_regular,
    median(shortfall)                          as median_shortfall,
    median(shortfall_share) * 100              as median_shortfall_pct
from sip_results
group by all
order by horizon, asset_class;

-- median path across funds; the median of each column is taken separately
create or replace table sip_path_by_class as
select
    p.asset_class,
    s.horizon,
    s.month,
    max(s.invested)                            as invested,
    median(s.value_direct)                     as median_value_direct,
    median(s.value_regular)                    as median_value_regular,
    median(s.value_direct - s.value_regular)   as median_gap
from sip_paths s
join pairs p using (pair_id)
group by all
order by asset_class, horizon, month;

-- 0.1 pp bins of the lifetime gap, clipped to -0.1 .. 3 pp for the chart
create or replace table gap_histogram as
select
    asset_class,
    least(greatest(floor(gap_pp * 10) / 10, -0.1), 3.0) as bin_pp,
    count(*)                                             as funds
from fund_returns
where asset_class in ('Equity', 'Debt', 'Hybrid', 'Index')
group by 1, 2
order by asset_class, bin_pp;

create or replace table coverage as
select 'open-ended schemes in AMFI list'      as step, count(distinct scheme_name || amc) as n from schemes
union all select 'schemes with plain-growth plans',  count(*) from pairing_report
union all select 'paired one direct to one regular', count(*) from pairing_report where status = 'paired'
union all select 'pairs after excluding ETFs',       count(*) from pairs
union all select 'pairs with clean, gap-free prices', count(*) from pair_quality where usable
union all select 'pairs with 3+ years (analysed)',    count(*) from fund_returns
union all select 'pairs with a full 10-year SIP',     count(*) from sip_results where horizon = 10;
