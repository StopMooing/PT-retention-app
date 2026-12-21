import json,re,sys,glob
foods={f['key']:f for f in json.load(open('/tmp/ingredients.json'))}
EXTRA={'OFF-8935005314451':{'label':'Rice paper sheets','kcal':342,'p':'0.70','c':'84.20','f':'0.30'}}
foods.update({k:{**v,'key':k} for k,v in EXTRA.items()})
MEAT={'F002594','AUSNUT-18101064','F002593','F002806','F000739','F005049','F004299','F010386','F007459','F000192','F008111','F006899'}
FISH={'OFF-9310768107080','F007433','AUSNUT-15101066','F007864','AUSNUT-15101001','AUSNUT-15101025','F007853','F008359','F008004','F008026'}
DAIRY={'COLES-1856583','F005614','AUSNUT-19402004','AUSNUT-19401024','AUSNUT-19404001','F002413','F001973','OFF-9339687222223','F002406','BRAND-perfect-italiano-light-ricotta','AUSNUT-19401004','F002472','F009694','F002466','UNFNSHD-paneer','AUSNUT-19203001','F007491','F008029','F002921','F001215'}
EGG={'F003729','AUSNUT-23302004'}
GLUTEN={'F001537','F001553','F001621','F006143','F005858','F001137','F006458','F006465','AUSNUT-12302010','F001683','F003239','AUSNUT-12401002','F004009','F006043','F001401','OFF-9310043005537','AUSNUT-12101006','F001215','F004007','F000233','F010990','F008067','F008026','F008008','AUSNUT-25201003','F009072'}
HONEY={'F004380'}
slug=lambda s: re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')[:60]
recipes=[];errors=[]
for path in sorted(glob.glob('[1-4]-*.txt')):
    for block in open(path).read().split('\n## ')[0:]:
        block=block.strip()
        if not block: continue
        block=block.lstrip('# ').strip()
        lines=block.split('\n')
        head=[x.strip() for x in lines[0].split('|')]
        if len(head)!=6: errors.append(('head',lines[0])); continue
        meal,name,desc,prep,cook,tip=head
        ings=[];steps=[]
        for ln in lines[1:]:
            ln=ln.rstrip()
            if not ln: continue
            if ln.startswith('- '): steps.append(ln[2:].strip()); continue
            m=re.match(r'^(\S+) ([\d.]+) (.+?)(?: =(.+))?$',ln)
            if not m: errors.append(('ing',name,ln)); continue
            key,g,measure,label=m.groups()
            if key not in foods: errors.append(('key',name,key)); continue
            f=foods[key]
            ings.append({'key':key,'grams':float(g),'measure':measure.strip(),'label':(label or f['label']).strip(),
                         'each_label':'egg' if key=='F003729' else None,'each_grams':50 if key=='F003729' else None})
        keys={i['key'] for i in ings}
        diets=[]
        if not keys&(MEAT|FISH): diets.append('vegetarian')
        if not keys&MEAT: diets.append('pescatarian')
        if not keys&(MEAT|FISH|DAIRY|EGG|HONEY): diets.append('vegan')
        if not keys&DAIRY: diets.append('dairyfree')
        if not keys&GLUTEN: diets.append('glutenfree')
        kcal=sum(i['grams']/100*float(foods[i['key']]['kcal']) for i in ings)
        p=sum(i['grams']/100*float(foods[i['key']]['p']) for i in ings)
        c=sum(i['grams']/100*float(foods[i['key']]['c']) for i in ings)
        fa=sum(i['grams']/100*float(foods[i['key']]['f']) for i in ings)
        for t in (name,desc,tip,*steps):
            if '\u2014' in t or '\u2013' in t: errors.append(('dash',name))
        recipes.append({'slug':'lib-'+slug(name),'meal_type':meal,'name':name,'description':desc,'prep_minutes':int(prep),'cook_minutes':int(cook),'tip':tip,'steps':steps,'diets':diets,'ingredients':ings,'_kcal':round(kcal),'_p':round(p,1),'_c':round(c,1),'_f':round(fa,1)})
print('recipes',len(recipes),'errors',len(errors))
for e in errors[:20]: print(e)
from collections import Counter
print(Counter(r['meal_type'] for r in recipes))
print('dup slugs',[s for s,n in Counter(r['slug'] for r in recipes).items() if n>1])
json.dump(recipes,open('recipes.json','w'))
