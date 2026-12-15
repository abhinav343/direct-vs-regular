-- Month-end NAV panel for every pair, plus a data-quality screen.
-- Input : pairs, raw_nav(scheme_code, month, nav_date, nav)
-- Output: pair_nav(pair_id, month, nav_direct, nav_regular, ratio)
--         pair_quality(pair_id, n_months, max_ratio_jump, first_month,
--                      last_month, usable)
--
-- ratio = nav_regular / nav_direct. The two plans hold the same assets, so
-- this ratio can only drift down slowly (the extra fee) - it cannot jump.
-- A one-month move of more than 5% means a data error (a NAV typed wrong,
-- a unit split booked in one plan only) and the pair is set aside.

create or replace table pair_nav as
select
    p.pair_id,
    d.month,
    d.nav      as nav_direct,
    r.nav      as nav_regular,
    r.nav / d.nav as ratio
from pairs p
join raw_nav d on d.scheme_code = p.direct_code
join raw_nav r on r.scheme_code = p.regular_code and r.month = d.month
where abs(date_diff('day', d.nav_date, r.nav_date)) <= 3;

create or replace table pair_quality as
with steps as (
    select
        pair_id,
        month,
        ratio,
        ratio / lag(ratio) over (partition by pair_id order by month) - 1 as ratio_step,
        date_diff('month',
                  lag(month) over (partition by pair_id order by month),
                  month) as month_step
    from pair_nav
)
select
    pair_id,
    count(*)                                 as n_months,
    min(month)                               as first_month,
    max(month)                               as last_month,
    coalesce(max(abs(ratio_step)), 0)        as max_ratio_jump,
    coalesce(max(month_step), 1)             as max_month_gap,
    max(abs(ratio_step)) is null or max(abs(ratio_step)) <= 0.05 as clean,
    -- usable: clean, no holes in the monthly series, still priced at the end
    (max(abs(ratio_step)) is null or max(abs(ratio_step)) <= 0.05)
      and coalesce(max(month_step), 1) = 1
      and max(month) = (select max(month) from raw_nav) as usable
from steps
group by pair_id;
