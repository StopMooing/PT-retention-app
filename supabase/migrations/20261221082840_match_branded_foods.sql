-- Typed food logging: the best product of a named brand for each food a person typed
-- ("a Chobani Fit vanilla"). Brands compare letters and digits only, so "Arnott's" and
-- "arnotts" agree. Returns the product's serving size too, so "a tub" can use the real
-- tub. Foods are public reference data; runs as the caller.
create or replace function public.match_branded_foods(queries text[], brands text[])
returns table (ord integer, id uuid, name text, brand text, calories integer, protein_g numeric, carbs_g numeric, fats_g numeric, serving_size_g numeric, score numeric)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with q as (
    select x.ord::int as ord, trim(x.query) as query,
      regexp_replace(lower(coalesce(brands[x.ord::int], '')), '[^a-z0-9]', '', 'g') as b
    from unnest(queries[1:40]) with ordinality as x(query, ord)
    where char_length(trim(x.query)) between 2 and 200
  ),
  toks as (
    select q.ord, q.query, q.b,
      coalesce(array_agg(regexp_replace(regexp_replace(w.t, 'ies$', ''), '(es|s)$', '') order by w.n)
        filter (where length(w.t) >= 3 and position(w.t in q.b) = 0), '{}') as tk
    from q, regexp_split_to_table(lower(q.query), '[^a-z]+') with ordinality as w(t, n)
    where char_length(q.b) between 2 and 60
    group by q.ord, q.query, q.b
  )
  select t.ord, m.id, m.name, m.brand, m.calories, m.protein_g, m.carbs_g, m.fats_g, m.serving_size_g, round(m.score, 2)
  from toks t
  join lateral (
    select f.id, f.name, f.brand, f.calories, f.protein_g, f.carbs_g, f.fats_g, f.serving_size_g, (
        case when cardinality(t.tk) = 0 then 0
             else 2.0 * (select count(*) from unnest(t.tk) w where lower(f.name) ~ ('\m' || w))::numeric / cardinality(t.tk) end
        + similarity(lower(f.name), lower(t.query))
        - 0.003 * length(f.name)
      )::numeric as score
    from public.foods f
    where f.brand is not null
      and regexp_replace(lower(f.brand), '[^a-z0-9]', '', 'g') like '%' || t.b || '%'
    order by 9 desc, length(f.name)
    limit 1
  ) m on true
  order by t.ord;
$$;
