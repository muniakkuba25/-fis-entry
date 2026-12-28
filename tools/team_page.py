#!/usr/bin/env python3
"""Writes team/index.html, the Team races app, from index.html.

Team races is the same page in its team mode (index.html picks the mode from the address), at its own address
…/team/, with its own name, icon and Home Screen settings (team.webmanifest) from the start: Safari keeps the
first settings file a page names, so a script can't switch them later. The only difference between the two pages
is the block between <!-- app-head --> and <!-- /app-head -->, plus <base href="../"> so that the scripts, data
and links of the page are found where they are.

After every change to index.html:   python3 tools/team_page.py
To see whether team/index.html is up to date:   python3 tools/team_page.py --check
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
START, END = '<!-- app-head', '<!-- /app-head -->'
TEAM = '''<!-- app-head: Team races. This page is written by tools/team_page.py from ../index.html:
     change that page, then run it. -->
<base href="../">
<link rel="apple-touch-icon" href="team-touch-icon.png">
<link rel="icon" type="image/png" href="team-favicon.png">
<link rel="manifest" href="team.webmanifest">
<meta name="apple-mobile-web-app-title" content="Team Races">
<title>Team races</title>
<!-- /app-head -->'''


def team_page() -> str:
    src = (ROOT / 'index.html').read_text(encoding='utf-8')
    if src.count(START) != 1 or src.count(END) != 1:
        sys.exit('index.html needs exactly one <!-- app-head … --> … <!-- /app-head --> block')
    i, j = src.index(START), src.index(END) + len(END)
    if '<link rel="manifest"' in src[:i] or '<base' in src[:i]:
        sys.exit('index.html: the Home Screen settings must be inside the app-head block')
    return src[:i] + TEAM + src[j:]


def main() -> None:
    out, dst = team_page(), ROOT / 'team' / 'index.html'
    if '--check' in sys.argv:
        ok = dst.exists() and dst.read_text(encoding='utf-8') == out
        print('team/index.html is up to date' if ok else 'team/index.html is out of date: run python3 tools/team_page.py')
        sys.exit(0 if ok else 1)
    dst.parent.mkdir(exist_ok=True)
    dst.write_text(out, encoding='utf-8')
    print('wrote team/index.html')


if __name__ == '__main__':
    main()
