#!/usr/bin/env python3
"""Rebuild calendar.json (upcoming FIS alpine races, cancelled ones flagged) and athletes.json
(newest FIS points list) for the entry-form app.

  python3 -I refresh.py OUTDIR           full: every upcoming race, and the FIS points list
  python3 -I refresh.py OUTDIR --quick   quick: only the events of the next two weeks are read again and
                                         merged into OUTDIR/calendar.json; the points list is left alone.
                                         It never fails: if FIS can't be read, the old data stays."""
import re, json, html, os, sys, io, csv, zipfile, time, datetime, urllib.request, concurrent.futures as cf

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
UA = {'User-Agent': 'Mozilla/5.0'}
TODAY = datetime.date.today()
QUICK = '--quick' in sys.argv[2:]
WINDOW = 14                                                           # quick: days ahead that are read again
SEASON = TODAY.year + 1 if TODAY.month >= 7 else TODAY.year          # 2026/27 season = 2027
DM = {'slalom': 'SL', 'giant slalom': 'GS', 'super g': 'SG', 'super-g': 'SG', 'downhill': 'DH', 'alpine combined': 'AC',
      'alpine team combined': 'AC', 'team combined': 'AC', 'super combined': 'AC', 'combined': 'AC', 'parallel giant slalom': 'PAR',
      'parallel slalom': 'PAR', 'team parallel': 'PAR', 'parallel': 'PAR', 'city event': 'PAR'}

def get(url, tries=4):
    for k in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()
        except Exception:
            if k == tries - 1: raise
            time.sleep(3 + 5 * k)

YESTERDAY = TODAY - datetime.timedelta(days=1)

def done(msg):  # quick mode: keep the old data and end without an error
    print('quick:', msg); sys.exit(0)

# ---- calendar: list of events, then each upcoming event's races ----
def listing(month):  # the season's events, or one month's ("01-2027")
    return get(f'https://www.fis-ski.com/DB/alpine-skiing/calendar-results.html?eventselection=&place=&sectorcode=AL&seasoncode={SEASON}'
               f'&categorycode=&disciplinecode=&gendercode=&racedate=&racecodex=&nationcode=&seasonmonth={month}&saveselection=-1&seasonselection=').decode('utf-8', 'replace')

def spans(cal):  # (first day, last day, event id); a day that can't be read stays None
    out = []
    for st, en, mo, eid in re.findall(r'data-navstart="(\d+)" data-navend="(\d+)" data-navmonth="(\d+)" id="(\d+)"', cal):
        mo = int(mo); y = SEASON - 1 if mo >= 7 else SEASON
        emo, ey = (mo + 1, y) if int(en) < int(st) else (mo, y)
        if emo == 13: emo, ey = 1, ey + 1
        try: a = datetime.date(y, mo, int(st))
        except ValueError: a = None
        try: b = datetime.date(ey, emo, int(en))
        except ValueError: b = None
        out.append((a, b, eid))
    return out

old = None
if QUICK:
    try: old = json.load(open(os.path.join(OUT, 'calendar.json'), encoding='utf-8'))
    except Exception: old = None
    if not (old and old.get('season') == SEASON and old.get('races') and all('e' in r for r in old['races'])):
        print('quick: no calendar.json with event numbers yet, so a full refresh'); QUICK = False

if QUICK:
    lo, hi = TODAY - datetime.timedelta(days=7), TODAY + datetime.timedelta(days=WINDOW)   # an event lasts up to a week
    months = sorted({((lo + datetime.timedelta(days=i)).year, (lo + datetime.timedelta(days=i)).month) for i in range((hi - lo).days + 1)})
    found = []
    for y, m in months:
        try: found += spans(listing(f'{m:02d}-{y}'))
        except Exception: done(f'the FIS calendar for {m:02d}-{y} could not be read: the old data stays')
    events = [eid for a, b, eid in found if (a is None or a <= hi) and (b is None or b >= YESTERDAY)]
else:
    events = [eid for a, b, eid in spans(listing(f'X-{SEASON}')) if b is None or b >= YESTERDAY]
    if len(events) < 20: sys.exit(f'only {len(events)} events found: FIS page changed? not publishing')

def event(eid):
    try:
        return eid, get(f'https://www.fis-ski.com/DB/general/event-details.html?sectorcode=AL&eventid={eid}&seasoncode={SEASON}').decode('utf-8', 'replace')
    except Exception:
        return eid, None

races, failed, read = [], 0, set()
with cf.ThreadPoolExecutor(6) as ex:
    for eid, s in ex.map(event, events):
        t = s and re.search(r'<title>FIS \| (.*?) \(([A-Z]{3})\) - Event Details', s)
        if not t: failed += 1; continue    # not read, or not an event page: its races stay as they were
        read.add(eid)
        place, nat = html.unescape(t.group(1)).strip(), t.group(2)
        body = s[s.find('id="eventdetailscontent"'):]
        for p in re.split(r'<div class="table-row reset-padding[^"]*">', body)[1:]:
            rid = re.search(r'raceid=(\d+)', p); dt = re.search(r'data-date="(\d{4}-\d{2}-\d{2})"', p)
            txt = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', p))
            m = re.search(r'(\d{1,2} [A-Z][a-z]{2})(?: \d{1,2}:\d{2})? (\d{4}) ', txt)
            if not (rid and dt and m): continue
            after = re.sub(r'^(review|live|results) ', '', txt[m.end():].strip()).lower()
            disc = next((DM[n] for n in sorted(DM, key=len, reverse=True) if after.startswith(n)), '')
            g = re.search(r'gender__item_([mlwfa])', p)
            cats = re.findall(r'<div class="g-xs-12 justify-left">\s*([^<]+?)\s*</div>', p)
            cat = cats[0] if cats else ''
            if cat == 'TRA': continue
            races.append({'id': 'r' + rid.group(1), 'codex': m.group(2), 'date': dt.group(1), 'place': place, 'nat': nat, 'cat': cat,
                          'disc': disc, 'g': {'m': 'M', 'l': 'F', 'w': 'F', 'f': 'F'}.get(g.group(1) if g else '', ''),
                          'x': 1 if 'title="Cancelled"' in p else 0, 'e': eid})
if failed > len(events) * 0.1:
    if QUICK: done(f'{failed} of {len(events)} event pages could not be read: the old data stays')
    sys.exit(f'{failed} of {len(events)} event pages failed: not publishing')
if QUICK:  # the events read now replace their old races; every other event keeps its races until the next full refresh
    new = races
    races = [r for r in old['races'] if r['e'] not in read] + new
    before = {r['id']: r for r in old['races']}
    changed = sum(1 for r in new if before.get(r['id']) != r) + sum(1 for r in old['races'] if r['e'] in read and r['id'] not in {n['id'] for n in new})
races = [r for r in races if r['date'] >= YESTERDAY.isoformat()]
races.sort(key=lambda r: (r['date'], r['place'], r['codex']))
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
json.dump({'updated': now, 'season': SEASON, 'races': races}, open(os.path.join(OUT, 'calendar.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
if QUICK:
    print(f'quick: {len(read)} events of the next {WINDOW} days read again ({failed} failed), {changed} races new or changed; {len(races)} races in all')
    sys.exit(0)
print(f'calendar: {len(races)} races ({sum(r["x"] for r in races)} cancelled) from {len(events)} events, {failed} failed')

# ---- athletes: newest FIS points list ----
pl = get('https://www.fis-ski.com/DB/alpine-skiing/fis-points-lists.html').decode('utf-8', 'replace')
# the links point at www.fis-ski.com or assets.fis-ski.com; the same file is on www.fis-ski.com
zips = re.findall(r'https://(?:www|assets)\.fis-ski\.com/DB/v2/download/fis-list/(AL[^"/]+?\.zip)', pl)
if zips:
    try: data = get('https://www.fis-ski.com/DB/v2/download/fis-list/' + zips[0])
    except Exception: data = get('https://assets.fis-ski.com/DB/v2/download/fis-list/' + zips[0])
    z = zipfile.ZipFile(io.BytesIO(data))
    com = next(n for n in z.namelist() if n.endswith('com.csv'))
    rows = list(csv.DictReader(io.StringIO(z.read(com).decode('utf-8', 'replace')), delimiter='\t'))
    ath = [[r['Fiscode'], r['Lastname'], r['Firstname'], 'F' if r['Gender'] in ('W', 'L', 'F') else 'M', (r['Birthdate'] or '')[:4], r['Nationcode']]
           for r in rows if r.get('Fiscode')]
    if len(ath) > 5000:
        json.dump(ath, open(os.path.join(OUT, 'athletes.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
        print(f'athletes: {len(ath)} from {zips[0].rsplit("/", 1)[-1]}')
    else:
        print('athletes: list too short, kept the old one')
else:
    print('athletes: no points list link found, kept the old one')
