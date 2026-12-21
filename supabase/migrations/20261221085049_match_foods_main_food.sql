-- Food matching: a food whose main name (before the first comma) has a word the person
-- didn't say loses to one that doesn't, so "Potato, chips" no longer matches "Sweet
-- potato, chips" and lean beef mince no longer matches pork and beef mince. Tested against
-- 109 foods from typed meals: 4 matches changed, both that clear the bar for the better.
create or replace function public.match_foods(queries text[])
returns table (ord integer, query text, id uuid, name text, calories integer, protein_g numeric, carbs_g numeric, fats_g numeric, score numeric)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with q as (
    select x.ord::int as ord, trim(x.query) as query
    from unnest(queries[1:40]) with ordinality as x(query, ord)
    where char_length(trim(x.query)) between 2 and 200
  ),
  toks as (
    select q.ord, q.query,
      array_agg(regexp_replace(regexp_replace(w.t, 'ies$', ''), '(es|s)$', '') order by w.n) as tk,
      lower(q.query) ~ '\m(full|regular|whole)\M' as q_full,
      lower(q.query) ~ '\m(low|skim|skimmed|light|lite|reduced)\M' as q_low,
      lower(q.query) ~ '\m(no|without|only)\M' as q_part
    from q, regexp_split_to_table(lower(q.query), '[^a-z]+') with ordinality as w(t, n)
    where length(w.t) >= 3
    group by q.ord, q.query
  )
  select t.ord, t.query, b.id, b.name, b.calories, b.protein_g, b.carbs_g, b.fats_g, round(b.score, 2)
  from toks t
  left join lateral (
    select f.id, f.name, f.calories, f.protein_g, f.carbs_g, f.fats_g, (
        2.0 * (select count(*) from unnest(t.tk) w where lower(f.name) ~ ('\m' || w))::numeric / cardinality(t.tk)
        + similarity(lower(f.name), lower(t.query))
        + case when split_part(lower(f.name), ',', 1) ~ ('\m' || t.tk[1]) then 0.6 else 0 end
        - case when (select count(*) from unnest(t.tk) w where split_part(lower(f.name), ',', 1) ~ ('\m' || w)) = 0 then 0.5 else 0 end
        - 0.4 * (select count(*) from unnest(array['powder','dried','dish','beverage','chip','flavoured','coated','sauce','fried','mix','juice','oil','flour','bar','spread','dessert','homemade']) p
                 where lower(f.name) ~ ('\m' || p) and not (p = any(t.tk)))
        - case when t.q_full and lower(f.name) ~ '\m(low|skim|skimmed|light|lite|reduced|99)\M' then 1.2 else 0 end
        - case when t.q_low and lower(f.name) ~ '\m(full|regular|whole)\M' then 1.2 else 0 end
        - case when not t.q_part and lower(f.name) ~ '\m(no roll|no bun|without|fat only|lean only)\M' then 1.0 else 0 end
        - case when position(',' in f.name) > 0 and exists (
                 select 1 from regexp_split_to_table(split_part(lower(f.name), ',', 1), '[^a-z]+') nt
                 where length(nt) >= 3 and not exists (select 1 from unnest(t.tk) w where nt ~ ('^' || w))) then 0.6 else 0 end
        - 0.004 * length(f.name)
      )::numeric as score
    from public.foods f
    where lower(f.name) ~ ('\m' || t.tk[1]) or lower(f.name) % lower(t.query)
    order by 7 desc, length(f.name)
    limit 1
  ) b on true
  order by t.ord;
$$;
