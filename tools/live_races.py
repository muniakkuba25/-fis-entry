#!/usr/bin/env python3
"""Build live/races.json for the Live FIS points page: the FIS alpine races from yesterday to the day after
tomorrow (not the World Cup level), each with its start list, or its result and the FIS points it gave,
from www.fis-ski.com.

  python3 -I tools/live_races.py OUTDIR            full: the calendar, and every event and race page of those days
                                                   (a race that is already official is not read again)
  python3 -I tools/live_races.py OUTDIR --quick    only the races on now: started, or about to start, and not
                                                   official yet; they are read again from their race pages.
                                                   Nothing is read or written when no race is on, and it never
                                                   fails: if FIS can't be read, the old data stays.
  python3 -I tools/live_races.py --test PAGE.html ...   reads saved race pages"""
import re, json, html, os, sys, gzip, time, datetime, threading, urllib.request, concurrent.futures as cf

HDR = {'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'gzip'}
DM = {'slalom': 'SL', 'giant slalom': 'GS', 'super g': 'SG', 'super-g': 'SG', 'downhill': 'DH', 'alpine combined': 'AC',
      'alpine team combined': 'AC', 'team combined': 'AC', 'super combined': 'AC', 'combined': 'AC', 'parallel giant slalom': 'PAR',
      'parallel slalom': 'PAR', 'team parallel': 'PAR', 'parallel': 'PAR', 'city event': 'PAR'}
POINTS = {'SL', 'GS', 'SG', 'DH', 'AC'}
SKIP = {'TRA', 'WC', 'WSC', 'OWG', 'COM', 'WQUA'}   # training, and the World Cup level, which the app leaves out
STAT = {'did not finish 1st run': 'DNF1', 'did not finish 2nd run': 'DNF2', 'disqualified 1st run': 'DSQ1', 'disqualified 2nd run': 'DSQ2',
        'did not start 1st run': 'DNS1', 'did not start 2nd run': 'DNS2', 'not permitted to start': 'DNS1', 'did not qualify': 'DNQ',
        'did not qualify for 2nd run': 'DNQ', 'did not finish': 'DNF1', 'disqualified': 'DSQ1', 'did not start': 'DNS1'}
UTC = datetime.timezone.utc
NET, LOCK = [0, 0], threading.Lock()   # bytes over the network, and once unpacked

def get(url, tries=4):
    for k in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers=HDR), timeout=90)
            b = r.read(); n = len(b)
            if r.headers.get('Content-Encoding') == 'gzip': b = gzip.decompress(b)
            with LOCK: NET[0] += n; NET[1] += len(b)
            return b.decode('utf-8', 'replace')
        except Exception:
            if k == tries - 1: raise
            time.sleep(3 + 5 * k)

def text(s): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()

def hund(v):
    m = re.fullmatch(r'(?:(\d+):)?(\d{1,2})\.(\d{2})', (v or '').strip())
    return (int(m.group(1) or 0) * 60 + int(m.group(2))) * 100 + int(m.group(3)) if m else None

def parse_race(s):
    """kind ('start', 'result' or 'none'), run start times [(label, iso)], rows of the start list or result"""
    s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
    t = re.search(r'<title>FIS \| Alpine Skiing (Start List|Results|Competition) -', s)
    kind = {'Start List': 'start', 'Results': 'result'}.get(t.group(1) if t else '', 'none')
    head = s[:s.find('id="eventRaces"')] if 'id="eventRaces"' in s else s[:200000]
    runs = [(n.strip().rstrip(':'), iso) for n, iso in
            re.findall(r'<div class="schedule-list__event">([^<]+)</div>.*?data-iso-date="([^"]+)"', head, re.S)]
    if not runs:   # a results page has the runs' start times in its technical data
        runs = [(f'Run {k + 1}', iso) for k, iso in enumerate(re.findall(
            r'>\s*Start Time\s*</div>\s*<div[^>]*>\s*<div class="timezone-time"[^>]*?data-iso-date="([^"]+)"', s))]
    if not runs:
        d = re.search(r'event-header__date.*?data-iso-date="([^"]+)"', head, re.S)
        if d: runs = [('Start', d.group(1))]
    i = s.find('id="events-info-results"')
    if i < 0 or kind == 'none': return 'none', runs, [], None
    cols = [re.sub(r'\s+', ' ', x).strip() for x in re.findall(r'<div class="[^"]*pale[^"]*">([^<]*)</div>', s[max(0, i - 4000):i])]
    vcols = [c for c in cols if c not in ('Athlete', 'Nation')]
    body = s[i:]
    stop = re.search(r'<footer|id="footer"', body)
    if stop: body = body[:stop.start()]
    out, status, pen = [], '', None
    for part in re.split(r'(<div class="g-xs-24 bold">[^<]*</div>|<a class="table-row"[^>]*>.*?</a>)', body, flags=re.S):
        h = re.fullmatch(r'<div class="g-xs-24 bold">([^<]*)</div>', part)
        if h: status = STAT.get(h.group(1).strip().lower(), 'DNF1'); continue
        if not part.startswith('<a class="table-row"'): continue
        name = re.search(r'athlete-name">([^<]*)<', part); nat = re.search(r'country__name-short">([^<]*)<', part)
        vals = [text(v) for c, v in re.findall(r'<div class="([^"]*)"[^>]*>((?:\s*<span[^>]*>[^<]*</span>)?[^<]*)</div>', part)
                if 'athlete-name' not in c and 'constructor-name' not in c]
        row = dict(zip(vcols, vals))
        if not re.fullmatch(r'\d{4,9}', row.get('FIS code', '')): continue
        runs_t = [hund(row[c]) for c in vcols if re.fullmatch(r'Run \d', c) and hund(row.get(c))]
        aw = round(float(row['FIS Points']) * 100) if re.fullmatch(r'\d+\.\d{2}', row.get('FIS Points', '')) else None
        if kind == 'result' and pen is None and row.get('Rank') == '1' and aw is not None: pen = aw
        out.append([row.get('Bib', ''), row['FIS code'], re.sub(r'\s+', ' ', html.unescape(name.group(1))).strip() if name else '',
                    nat.group(1).strip() if nat else '', row.get('Year', ''),
                    status or ('' if kind == 'start' else 'QLF'), runs_t, hund(row.get('Tot. Time') or row.get('Time')), aw])
    return kind, runs, out, pen

def stamp(t): return t.strftime('%Y-%m-%dT%H:%MZ')
def when(s):
    """a time from FIS (with its UTC offset) or one of ours, as a UTC datetime; None if it can't be read"""
    try:
        t = datetime.datetime.fromisoformat(str(s).replace('Z', '+00:00'))
        return t if t.tzinfo else None
    except ValueError:
        return None
def done(msg):  # quick mode ends here, the old data stays
    print(msg); sys.exit(0)

def read_race(r):
    """read the race page again; keeps the race's old data if the page can't be read"""
    try: kind, runs, rows, pen = parse_race(get(f'https://www.fis-ski.com/DB/general/results.html?sectorcode=AL&raceid={r["id"]}'))
    except Exception: return False
    r['kind'] = kind; r['runs'] = [iso for _, iso in runs]; r['at'] = stamp(datetime.datetime.now(UTC))
    if rows: r['rows'] = rows
    else: r.pop('rows', None)
    if pen is not None: r['pen'] = pen
    else: r.pop('pen', None)
    return True

def due(r, now):
    """quick mode: read this race again now? Every run from 45 minutes before the start to 8 hours after it;
    once an hour from 12 hours before (the start list) to 30 hours after (official results)"""
    if r.get('x') or r.get('pen') is not None: return False
    t = next((x for x in map(when, r.get('runs') or []) if x), None)
    if t is None:
        if r['date'] not in (now.date().isoformat(), (now.date() - datetime.timedelta(days=1)).isoformat()): return False
    else:
        age = (now - t).total_seconds() / 3600
        if -0.75 <= age <= 8: return True
        if not -12 <= age <= 30: return False
    at = when(r.get('at'))
    return at is None or (now - at).total_seconds() >= 55 * 60

def write(out_dir, j):
    j['races'].sort(key=lambda r: (r['date'], r['place'], r['g'], r['codex']))
    p = os.path.join(out_dir, 'races.json')
    json.dump(j, open(p + '.new', 'w'), ensure_ascii=False, separators=(',', ':'))
    os.replace(p + '.new', p)

def quick(out_dir):
    try: old = json.load(open(os.path.join(out_dir, 'races.json')))
    except Exception: return full(out_dir)
    now = datetime.datetime.now(UTC)
    pick = [r for r in old.get('races', []) if due(r, now)]
    if not pick: done('quick: no race on now, nothing read')
    with cf.ThreadPoolExecutor(4) as ex: ok = sum(ex.map(read_race, pick))
    if not ok: done(f'quick: none of the {len(pick)} race pages could be read; the old data stays')
    old['updated'] = stamp(now)
    write(out_dir, old)
    print(f'quick: {len(pick)} races on now read again ({len(pick) - ok} failed), {NET[0] // 1024} KB from FIS')

def season_of(d): return d.year + 1 if d.month >= 7 else d.year

def full(out_dir):
    try: old = {r['id']: r for r in json.load(open(os.path.join(out_dir, 'races.json'))).get('races', [])}
    except Exception: old = {}
    now = datetime.datetime.now(UTC); today = now.date()
    lo, hi = today - datetime.timedelta(days=1), today + datetime.timedelta(days=2)
    # the month pages of the calendar from a week back (an event that started earlier) to the last day
    months = sorted({(d.year, d.month) for d in (today + datetime.timedelta(days=k) for k in range(-7, 3))})
    events, seen = {}, 0
    for y, m in months:
        season = season_of(datetime.date(y, m, 1))
        cal = get(f'https://www.fis-ski.com/DB/alpine-skiing/calendar-results.html?eventselection=&place=&sectorcode=AL&seasoncode={season}'
                  f'&categorycode=&disciplinecode=&gendercode=&racedate=&racecodex=&nationcode=&seasonmonth={m:02d}-{y}&saveselection=-1&seasonselection=')
        if 'id="calendardata"' not in cal: sys.exit(f'the FIS calendar page for {m:02d}-{y} looks different: not publishing')
        for st, en, mo, eid in re.findall(r'data-navstart="(\d+)" data-navend="(\d+)" data-navmonth="(\d+)" id="(\d+)"', cal):
            seen += 1
            mo = int(mo); yy = season - 1 if mo >= 7 else season
            try:
                start = datetime.date(yy, mo, int(st))
                emo, ey = (mo + 1, yy) if int(en) < int(st) else (mo, yy)
                if emo == 13: emo, ey = 1, ey + 1
                end = datetime.date(ey, emo, int(en))
            except ValueError:
                continue
            if start <= hi and end >= lo: events[eid] = season

    def event(eid):
        try: return get(f'https://www.fis-ski.com/DB/general/event-details.html?sectorcode=AL&eventid={eid}&seasoncode={events[eid]}')
        except Exception: return None

    races, failed = [], 0
    with cf.ThreadPoolExecutor(4) as ex:
        for s in ex.map(event, list(events)):
            if not s: failed += 1; continue
            t = re.search(r'<title>FIS \| (.*?) \(([A-Z]{3})\) - Event Details', s)
            if not t: failed += 1; continue
            place, nat = html.unescape(t.group(1)).strip(), t.group(2)
            body = s[s.find('id="eventdetailscontent"'):]
            for p in re.split(r'<div class="table-row reset-padding[^"]*">', body)[1:]:
                rid = re.search(r'raceid=(\d+)', p); dt = re.search(r'data-date="(\d{4}-\d{2}-\d{2})"', p)
                txt = text(p)
                m = re.search(r'(\d{1,2} [A-Z][a-z]{2})(?: \d{1,2}:\d{2})? (\d{4}) ', txt + ' ')
                if not (rid and dt and m) or not lo.isoformat() <= dt.group(1) <= hi.isoformat(): continue
                after = re.sub(r'^(review|live|results) ', '', txt[m.end():].strip()).lower()
                disc = next((DM[n] for n in sorted(DM, key=len, reverse=True) if after.startswith(n)), '')
                g = re.search(r'gender__item_([mlwfa])', p)
                cats = re.findall(r'<div class="g-xs-12 justify-left">\s*([^<]+?)\s*</div>', p)
                cat = cats[0] if cats else ''
                if cat in SKIP or disc not in POINTS: continue
                races.append({'id': int(rid.group(1)), 'codex': m.group(2), 'date': dt.group(1), 'place': place, 'nat': nat, 'cat': cat,
                              'disc': disc, 'g': {'m': 'M', 'l': 'F', 'w': 'F', 'f': 'F'}.get(g.group(1) if g else '', ''),
                              'x': 1 if 'title="Cancelled"' in p else 0})
    if failed > max(2, len(events) * 0.1): sys.exit(f'{failed} of {len(events)} event pages failed: not publishing')

    # a race page is read unless the race is cancelled, or it was official already, or a quick run read it minutes ago
    KEEP = ('kind', 'runs', 'rows', 'pen', 'at')
    read, bad = [], 0
    for r in races:
        o = old.get(r['id'])
        if r['x']: r['kind'] = 'none'; continue
        recent = o and when(o.get('at')) and (now - when(o.get('at'))).total_seconds() < 10 * 60
        if o and o.get('date') == r['date'] and (o.get('pen') is not None or recent):
            r.update({k: o[k] for k in KEEP if k in o}); continue
        read.append((r, o))
    with cf.ThreadPoolExecutor(4) as ex:
        for (r, o), ok in zip(read, ex.map(read_race, [r for r, _ in read])):
            if ok: continue
            bad += 1
            if o: r.update({k: o[k] for k in KEEP if k in o})
            else: r['kind'] = 'none'
    if bad > max(3, len(read) * 0.2): sys.exit(f'{bad} of {len(read)} race pages failed: not publishing')
    write(out_dir, {'updated': stamp(now), 'from': lo.isoformat(), 'to': hi.isoformat(), 'races': races})
    k = lambda x: sum(1 for r in races if r.get('kind') == x)
    print(f'races: {len(races)} from {lo} to {hi} ({sum(r["x"] for r in races)} cancelled), {k("start")} start lists, {k("result")} results; '
          f'{len(events)} events of {seen} in {len(months)} month pages, {len(read)} race pages read ({bad} failed), '
          f'{NET[0] // 1024} KB from FIS ({NET[1] // 1024} KB unpacked)')

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--test':
        for f in sys.argv[2:]:
            k, runs, rows, pen = parse_race(open(f, encoding='utf-8', errors='replace').read())
            print(f, k, runs, len(rows), 'penalty', pen); [print(' ', r) for r in rows[:3] + rows[-5:]]
    else:
        args = [a for a in sys.argv[1:] if not a.startswith('--')]
        (quick if '--quick' in sys.argv[1:] else full)(args[0] if args else '.')
