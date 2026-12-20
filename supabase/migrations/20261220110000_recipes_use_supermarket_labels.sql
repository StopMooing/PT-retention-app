-- Recipes: five packaged ingredients switched to a real Australian supermarket product,
-- where the product's label (Coles website, Open Food Facts, Perfect Italiano) differs from
-- the generic Food Standards figure by more than about 10%:
--   light Greek yoghurt  -> Coles Light Greek Style Yoghurt (less protein: 5.6 g, not 7.5 g)
--   light cream cheese   -> Woolworths Spreadable Light Cream Cheese
--   wholemeal Lebanese   -> Bazaar Wholemeal Lebanese Breads
--   tuna in springwater  -> Safcol Tuna in Springwater
--   light ricotta        -> Perfect Italiano Light Ricotta
-- Each ingredient row's numbers are worked out again from its grams (same as every other
-- row), then each changed recipe's totals are the sum of its rows (as for every recipe),
-- then each meal plan's daily averages move by exactly how much its recipes changed.
-- Clients' own targets, logs and plans are not touched.
begin;

create temp table swap on commit drop as
select o.id as old_id, n.id as new_id
from (values
  ('Yoghurt, Greek style, reduced fat (approx. 2%), natural', 'COLES-1856583'),
  ('Cheese, cream, plain, reduced fat', 'OFF-9339687222223'),
  ('Bread, flat (pita or Lebanese), wholemeal, commercial', 'OFF-9310043005537'),
  ('Tuna, unflavoured, canned in water, drained', 'OFF-9310768107080'),
  ('Cheese, ricotta, reduced fat', 'BRAND-perfect-italiano-light-ricotta')
) v(old_name, new_key)
join public.foods o on o.name = v.old_name
join public.foods n on n.public_food_key = v.new_key;

-- Each plan's daily totals before, by day.
create temp table plan_before on commit drop as
select i.plan_id, i.day_type, sum(r.calories * i.servings) as cal, sum(r.protein_g * i.servings) as p,
       sum(r.carbs_g * i.servings) as c, sum(r.fats_g * i.servings) as f
from public.meal_plan_library_items i join public.recipes r on r.id = i.recipe_id
group by 1, 2;

create temp table changed on commit drop as
select distinct ri.recipe_id from public.recipe_ingredients ri join swap s on s.old_id = ri.food_id;

update public.recipe_ingredients ri
set food_id = s.new_id,
    calories = round(ri.grams * n.calories / 100.0, 1),
    protein_g = round(ri.grams * n.protein_g / 100.0, 1),
    carbs_g = round(ri.grams * n.carbs_g / 100.0, 1),
    fats_g = round(ri.grams * n.fats_g / 100.0, 1)
from swap s join public.foods n on n.id = s.new_id
where ri.food_id = s.old_id;

update public.recipes r
set calories = round(t.cal), protein_g = round(t.p, 1), carbs_g = round(t.c, 1), fats_g = round(t.f, 1)
from (
  select ri.recipe_id, sum(ri.calories) as cal, sum(ri.protein_g) as p, sum(ri.carbs_g) as c, sum(ri.fats_g) as f
  from public.recipe_ingredients ri join changed ch on ch.recipe_id = ri.recipe_id
  group by 1
) t
where r.id = t.recipe_id;

update public.meal_plan_library m
set avg_calories = m.avg_calories + round(d.cal),
    avg_protein_g = m.avg_protein_g + round(d.p),
    avg_carbs_g = m.avg_carbs_g + round(d.c),
    avg_fats_g = m.avg_fats_g + round(d.f)
from (
  select a.plan_id, avg(a.cal - b.cal) as cal, avg(a.p - b.p) as p, avg(a.c - b.c) as c, avg(a.f - b.f) as f
  from (
    select i.plan_id, i.day_type, sum(r.calories * i.servings) as cal, sum(r.protein_g * i.servings) as p,
           sum(r.carbs_g * i.servings) as c, sum(r.fats_g * i.servings) as f
    from public.meal_plan_library_items i join public.recipes r on r.id = i.recipe_id
    group by 1, 2
  ) a join plan_before b on b.plan_id = a.plan_id and b.day_type = a.day_type
  group by 1
) d
where m.id = d.plan_id and (d.cal <> 0 or d.p <> 0 or d.c <> 0 or d.f <> 0);

commit;
