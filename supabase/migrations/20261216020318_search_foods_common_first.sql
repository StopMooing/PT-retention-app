-- Food search: the everyday food first. On top of the name match, a food ranks higher the
-- more often clients log it, when its name starts with the word typed, and for everyday
-- cuts and forms (mince, breast, steak, fillet, white, full cream, regular fat...). Fat
-- trimmings, offal, extracts and unusual animals sink. Same inputs, columns and limit.
create or replace function public.search_foods(search_query text)
returns table(id uuid, name text, calories integer, protein_g numeric, carbs_g numeric, fats_g numeric, fibre_g numeric, sugar_g numeric, sodium_mg numeric, saturated_fat_g numeric, source text)
language sql stable
set search_path to 'public', 'pg_temp'
as $function$
  with words as (
    select w from unnest(string_to_array(lower(trim(search_query)), ' ')) as w where w <> ''
  ),
  hits as (
    select f.id, similarity(lower(f.name), lower(search_query)) as score
    from public.foods f
    where not exists (select 1 from words where f.name not ilike '%' || words.w || '%')
    union all
    select t.food_id, case when t.term = lower(trim(search_query)) then 1.2 else similarity(t.term, lower(search_query)) * 0.5 end
    from public.food_search_terms t
    where not exists (select 1 from words where t.term not ilike '%' || words.w || '%')
  ),
  best as (
    select hits.id, max(hits.score) as score from hits group by hits.id
  ),
  used as (
    select i.food_id, count(*) as n from public.food_log_items i
    where i.food_id in (select best.id from best) group by i.food_id
  )
  select
    f.id, f.name, f.calories, f.protein_g, f.carbs_g, f.fats_g,
    f.fibre_g, f.sugar_g, f.sodium_mg, f.saturated_fat_g, f.source
  from best b
  join public.foods f on f.id = b.id
  left join used u on u.food_id = f.id
  order by
    b.score
    + 0.5 * ln(1 + coalesce(u.n, 0))
    + case when lower(f.name) like lower(trim(search_query)) || '%' then 0.25 else 0 end
    + case when f.name ~* '\m(mince|breast|steak|fillet|thigh|rump|white|full cream|regular fat|whole)\M' then 0.12 else 0 end
    + case when f.name ~* '\mraw\M' then 0.05 else 0 end
    - case when f.name ~* 'separable fat|dripping|tallow|lard|liver|kidney|tripe|heart|tongue|\mtail\M|extract|brain|gelatine|\mfeet\M' then 0.5 else 0 end
    - case when f.name ~* '\m(emu|duck|quail|goose|turkey egg|milkfish)\M' then 0.25 else 0 end
    desc,
    length(f.name) asc
  limit 20;
$function$;
