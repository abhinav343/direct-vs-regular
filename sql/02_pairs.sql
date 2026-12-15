-- Match each direct plan to its regular twin.
-- Input : schemes
-- Output: pairs(pair_id, amc, scheme_name, category, asset_class,
--               sub_category, direct_code, regular_code)
--
-- Both plans of a scheme hold the same portfolio; they differ only in the
-- expense ratio (the regular plan's includes the distributor commission).
-- A pair is kept only when the fund house lists exactly one plain-growth
-- direct plan and exactly one plain-growth regular plan under one scheme
-- name. Ambiguous names (several growth codes, e.g. lock-in variants) are
-- dropped rather than guessed; pairing_report counts what was dropped.

create or replace table growth_plans as
select *
from schemes
where option_kind = 'growth'
  and plan in ('Direct Plan', 'Regular Plan');

create or replace table pairing_report as
select
    amc,
    scheme_name,
    count(*) filter (where plan = 'Direct Plan')  as n_direct,
    count(*) filter (where plan = 'Regular Plan') as n_regular,
    case
        when count(*) filter (where plan = 'Direct Plan') = 1
         and count(*) filter (where plan = 'Regular Plan') = 1 then 'paired'
        when count(*) filter (where plan = 'Direct Plan') = 0
          or count(*) filter (where plan = 'Regular Plan') = 0 then 'one plan only'
        else 'ambiguous'
    end as status
from growth_plans
group by amc, scheme_name;

create or replace table pairs as
select
    row_number() over (order by d.amc, d.scheme_name) as pair_id,
    d.amc,
    d.scheme_name,
    d.category,
    d.asset_class,
    d.sub_category,
    d.scheme_code as direct_code,
    r.scheme_code as regular_code
from growth_plans d
join growth_plans r
  on  r.amc = d.amc
  and r.scheme_name = d.scheme_name
  and r.plan = 'Regular Plan'
join pairing_report p
  on  p.amc = d.amc
  and p.scheme_name = d.scheme_name
  and p.status = 'paired'
where d.plan = 'Direct Plan'
  and d.asset_class <> 'ETF';
