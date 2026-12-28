#!/usr/bin/env python3
"""Build live/points.json for the Live FIS points page from the newest FIS alpine points list download
(list header, F-values, category minimums, every athlete's points, and this season's results).
The file only changes when FIS publishes a new list.
Usage: python3 -I tools/live_points.py OUTDIR [list.zip]"""
import re, io, csv, json, os, sys, time, zipfile, urllib.request, datetime
OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
UA = {'User-Agent': 'Mozilla/5.0'}
def get(u):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120).read()
        except Exception:
            if k == 3: raise
            time.sleep(3 + 5 * k)
if len(sys.argv) > 2: data = open(sys.argv[2], 'rb').read()
else:
    page = get('https://www.fis-ski.com/DB/alpine-skiing/fis-points-lists.html').decode('utf-8', 'replace')
    # the links point at www.fis-ski.com or assets.fis-ski.com; the same file is on www.fis-ski.com
    zips = re.findall(r'https://(?:www|assets)\.fis-ski\.com/DB/v2/download/fis-list/(ALFP\d+F\.zip)', page)
    if not zips: sys.exit('no points list link found')
    try: data = get('https://www.fis-ski.com/DB/v2/download/fis-list/' + zips[0])
    except Exception: data = get('https://assets.fis-ski.com/DB/v2/download/fis-list/' + zips[0])
z = zipfile.ZipFile(io.BytesIO(data))
def rd(suf):
    name = next(n for n in z.namelist() if n.endswith(suf))
    return list(csv.DictReader(io.StringIO(z.read(name).decode('utf-8', 'replace')), delimiter='\t'))
H = lambda s: round(float(s) * 100) if s not in (None, '') else None
hdr = rd('hdr.csv')[0]; lid = int(hdr['Listid'])
DISCS = ['SL', 'GS', 'SG', 'DH', 'AC']
disc = {}
for d in rd('dis.csv'):
    if d['Gender'] == 'M': disc[d['Disciplinecode']] = [int(d['Fvalue']), int(d['Maxpoints']), [int(d['Adder%d' % i]) for i in range(5)]]
levels = {}
fc = list(csv.DictReader(io.StringIO(z.read('Fiscategory.txt').decode('utf-8', 'replace')), delimiter='\t'))
for c in fc:
    if c['Sectorcode'] == 'AL': levels[c['Catcode']] = (int(c['Racelevel'] or 0), c['Description'])
cats = {c['Catcode']: [int(float(c['Minfispoints'])), int(float(c['Maxfispoints'])), levels.get(c['Catcode'], (3, c['Catcode']))[0], levels.get(c['Catcode'], (3, c['Catcode']))[1]] for c in rd('cat.csv')}
com = {c['Competitorid']: c for c in rd('com.csv')}
pts = {}
for p in rd('pts.csv'):
    if p['Disciplinecode'] in DISCS and p['Fispoints']:
        pts.setdefault(p['Competitorid'], {})[p['Disciplinecode']] = [H(p['Fispoints']), int(p['Position'] or 0), p['Penalty'] or '']
rac = {r['Raceid']: r for r in rd('rac.csv')}
races, ridx, res = [], {}, {}
for x in rd('res.csv'):
    r = rac.get(x['Raceid'])
    if not r or r['Validforfispoints'] != '1' or x['Status'] != 'QLF' or not x['Racepoints'] or not r['Tolist'] or int(r['Tolist']) > lid: continue
    if r['Disciplinecode'] not in DISCS or x['Competitorid'] not in com: continue
    if x['Raceid'] not in ridx:
        ridx[x['Raceid']] = len(races)
        races.append([r['Racedate'], r['Place'], r['Nationcode'], r['Disciplinecode'], r['Catcode'], r['Racecodex'], H(r['Appliedpenalty'])])
    res.setdefault(com[x['Competitorid']]['Fiscode'], []).append([ridx[x['Raceid']], H(x['Racepoints'])])
ath = []
for cid, c in com.items():
    if cid not in pts or not c['Fiscode']: continue
    row = [c['Fiscode'], c['Lastname'], c['Firstname'], 'F' if c['Gender'] in ('W', 'L', 'F') else 'M', (c['Birthdate'] or '')[:4], c['Nationcode']]
    for d in DISCS: row += pts[cid].get(d, [None, None, ''])
    ath.append(row)
ath.sort(key=lambda a: (a[1].upper(), a[2].upper()))
if len(ath) < 5000 or not races: sys.exit('list looks wrong, not writing')
out = {'list': {'name': hdr['Listname'], 'number': int(hdr['Listnumber']), 'validFrom': hdr['Validfrom'], 'validTo': hdr['Validto'],
                'calc': hdr['Calculationdate'], 'endRace': hdr['Endracedate']},
       'disc': disc, 'cats': cats, 'races': races, 'ath': ath, 'res': res}
p = os.path.join(OUT, 'points.json')
json.dump(out, open(p + '.new', 'w'), ensure_ascii=False, separators=(',', ':'))
os.replace(p + '.new', p)
print(f"{hdr['Listname']}: {len(ath)} athletes, {len(races)} races, {sum(len(v) for v in res.values())} results")
