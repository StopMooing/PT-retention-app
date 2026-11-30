"""Match another app's exercise names (one per line) to our library.

Usage: python3 tools/exercise-import/match.py data/exercises/source/<list>.txt
Writes data/exercises/source/match.json: {matched: {their name: our name}, unmatched: [...],
groups: {normalised key: [their names]}}. Matching ignores word order, case, punctuation,
plurals and common shorthands (DB, KB, BB, body weight).
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
EX = ROOT / 'data' / 'exercises'
SYN = [
    (r'\bdb\b', 'dumbbell'), (r'\bkb\b', 'kettlebell'), (r'\bbb\b', 'barbell'), (r'\bbody weight\b', 'bodyweight'),
    (r'push[- ]?ups?\b', 'push up'), (r'pull[- ]?ups?\b', 'pull up'), (r'chin[- ]?ups?\b', 'chin up'), (r'sit[- ]?ups?\b', 'sit up'),
    (r'step[- ]?ups?\b', 'step up'), (r'skull ?crushers?', 'skull crusher'), (r'\blaying\b', 'lying'), (r'\bmedicinal\b', 'medicine'),
    (r'\bmed ?ball\b', 'medicine ball'), (r'\bdead ?bugs?\b', 'dead bug'), (r'\bsuper ?band\b', 'band'), (r'\bmini ?band\b', 'mini band'),
    (r'\bpulldowns?\b', 'pull down'), (r'\bpull downs?\b', 'pull down'), (r'\bparallel grip\b', 'neutral grip'), (r'\bnarrow grip\b', 'close grip'),
    (r'\bstiff leg\b', 'stiff leg'), (r'\bstraight leg deadlift\b', 'stiff leg deadlift'), (r'\brdl\b', 'romanian deadlift'),
    (r'\bt[- ]?bar\b', 'tbar'), (r'\bez[- ]?bar\b', 'ez'), (r'\bez\b', 'ez'), (r'\btricep\b', 'triceps'), (r'\bbicep\b', 'biceps'),
    (r'\bfarmer\b', 'farmers'), (r'\bdips\b', 'dip'), (r'\bsmith machine\b', 'smith'), (r'\bhammer grip\b', 'neutral grip'),
    (r'\bjumping jacks?\b', 'jumping jack'), (r'\bdouble unders?\b', 'double under'),
    (r'\bhigh[- ]to[- ]low\b', 'hightolow'), (r'\blow[- ]to[- ]high\b', 'lowtohigh'), (r'\bhigh-low\b', 'hightolow'), (r'\blow-high\b', 'lowtohigh'),
    (r'\bincline bench\b', 'incline'), (r'\bdecline bench\b', 'decline'), (r'\bflat bench\b', ' '),
]
DROP = {'the', 'a', 'and', 'with', 'of', 'on', 'to', 'flat'}

def norm(name):
    s = name.lower().replace('&', ' and ')
    s = re.sub(r"[’'`]", '', s)
    for a, b in SYN:
        s = re.sub(a, b, s)
    words = re.findall(r'[a-z0-9/.]+', s)
    out = []
    for w in words:
        if w in DROP:
            continue
        if len(w) > 3 and w.endswith('s') and not w.endswith('ss') and w not in ('triceps', 'biceps', 'abs', 'press'):
            w = w[:-1]
        out.append(w)
    return ' '.join(sorted(out))

def ours():
    names = {}
    for f in sorted(EX.glob('*.txt')):
        for raw in f.read_text().splitlines():
            if raw.startswith('## ') and not raw.startswith('## merge'):
                parts = [p.strip() for p in raw[3:].split('|')]
                name = parts[0]
                keys = [name]
                for p in parts[4:]:
                    if p.startswith('was '): keys.append(p[4:])
                    if p.startswith('aka '): keys += [a.strip() for a in p[4:].split(',') if a.strip()]
                for k in keys:
                    names.setdefault(norm(k), name)
    return names

if __name__ == '__main__':
    theirs = [l.strip() for l in open(sys.argv[1]) if l.strip()]
    index = ours()
    matched, unmatched, groups = {}, [], {}
    for t in theirs:
        k = norm(t)
        if k in index:
            matched[t] = index[k]
        else:
            unmatched.append(t)
            groups.setdefault(k, []).append(t)
    out = EX / 'source' / 'match.json'
    json.dump({'matched': matched, 'unmatched': unmatched, 'groups': groups}, open(out, 'w'), indent=1)
    print(f'ours {len(set(index.values()))}, theirs {len(theirs)}, matched {len(matched)} (to {len(set(matched.values()))} of ours), unmatched {len(unmatched)} in {len(groups)} distinct')
