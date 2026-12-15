-- Clean scheme master.
-- Input : raw_schemes(scheme_code, amc, category, scheme_name, plan, option)
-- Output: schemes, one row per open-ended scheme code, with a broad asset
--         class and a short sub-category name.
--
-- AMFI uses two category vocabularies side by side (the 2017 SEBI names,
-- e.g. 'Equity Scheme - Large Cap Fund', and older ones, e.g.
-- 'Income/Debt Oriented Schemes - Liquid Fund'), so both are mapped here.

create or replace table schemes as
with base as (
    select
        scheme_code,
        amc,
        category,
        scheme_name,
        plan,
        option,
        lower(category) as cat
    from raw_schemes
)
select
    scheme_code,
    amc,
    scheme_name,
    plan,
    option,
    category,
    case
        when cat like '%etf%' or cat like '%exchange traded%'            then 'ETF'
        when cat like '%index%'                                          then 'Index'
        when cat like '%fund of funds%' or cat like '%fof%'              then 'Fund of funds'
        when cat like '%hybrid%' or cat like '%arbitrage%'
             or cat like '%balanced%' or cat like '%equity savings%'     then 'Hybrid'
        when cat like '%equity%' or cat like '%elss%'                    then 'Equity'
        when cat like '%debt%' or cat like '%income%' or cat like '%liquid%'
             or cat like '%gilt%' or cat like '%money market%'
             or cat like '%overnight%'                                   then 'Debt'
        when cat like '%solution%' or cat like '%retirement%'
             or cat like '%children%'                                    then 'Solution oriented'
        else 'Other'
    end as asset_class,
    -- 'Equity Scheme - Large Cap Fund' -> 'Large Cap'
    trim(regexp_replace(
        regexp_replace(
            case when category like '% - %'
                 then regexp_extract(category, '.* - (.*)$', 1)
                 else category end,
            '(?i)\s*(fund|funds|scheme|schemes)$', ''),
        '\s+', ' ', 'g')) as raw_sub_category,
    -- normalised option: only a plain growth option counts as 'growth'
    case
        when regexp_matches(lower(trim(option)),
             '^\(?(direct |regular )?growth( option| plan)*\)?$') then 'growth'
        else 'other'
    end as option_kind
from base;

-- Merge sub-category names that mean the same thing under the two
-- vocabularies. Debt duration names ('Short Term' vs 'Short Duration') are
-- NOT merged: the definitions differ, so they stay separate.
create or replace table sub_category_map as
select * from (values
    ('Equity',        'ELSS- Tax Saver',                                   'ELSS'),
    ('Equity',        'Sectoral',                                          'Sectoral / Thematic'),
    ('Equity',        'Thematic',                                          'Sectoral / Thematic'),
    ('Equity',        'Sectoral/ Thematic',                                'Sectoral / Thematic'),
    ('Debt',          'Banking and PSU Debt',                              'Banking and PSU'),
    ('Hybrid',        'Balanced Advantage Fund/ Dynamic Asset Allocation', 'Balanced Advantage / Dynamic Asset Allocation'),
    ('Hybrid',        'Dynamic Asset Allocation or Balanced Advantage',    'Balanced Advantage / Dynamic Asset Allocation'),
    ('Fund of funds', 'FoF Domestic',                                      'Domestic'),
    ('Fund of funds', 'Fund of Funds Scheme (Domestic)',                   'Domestic'),
    ('Fund of funds', 'FoF Overseas',                                      'Overseas'),
    ('Fund of funds', 'Fund of Funds investing overseas',                  'Overseas'),
    ('Index',         'Equity',                                            'Equity index'),
    ('Index',         'Debt',                                              'Debt index'),
    ('Index',         'Index',                                             'Index (not split by AMFI)')
) t(asset_class, raw_sub_category, sub_category);

alter table schemes add column sub_category varchar;
update schemes s
set sub_category = coalesce(
    (select m.sub_category from sub_category_map m
      where m.asset_class = s.asset_class and m.raw_sub_category = s.raw_sub_category),
    s.raw_sub_category);
