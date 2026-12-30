# Alpine race entry form

A free website that fills in the FIS alpine entry form PDF.

- Quick entry: athletes, race and coach on one page, then download the signed PDF.
- Full form: one question for every box on the FIS entry form.
- Combine entries: several coaches' forms for the same place become one.
- Compare your runs (`compare/`): two videos of the same course on top of each other, with who is ahead and where.
- Race dates, codex and category come from the FIS calendar; FIS codes from the FIS points list.
- An athlete with no FIS code (or one that isn't in the FIS list) is looked up in the FIS list by name and year of birth. Team races and Check and sign show who it could be; the code is used only after someone taps “Use this code” (and “Undo” takes it back).
- Team races as its own app at `team/`: the races in the team's Google Sheet, then check, sign and download or email the PDF; its own name, icon and Home Screen settings (`team.webmanifest`). `team/index.html` is this page with another `app-head` block (and `<base href="../">`): it is written by `python3 tools/team_page.py` after every change to `index.html` (the GitHub job “Team races page” does it too, if it was forgotten). It has to be its own page because Safari keeps the first Home Screen settings a page names, so a script can't switch them. Old links to `?app=team` lead there.
- Share link (`team/?join=<sheet id>`): “Share with your team” at the bottom of Team races makes a link that opens Team races with the team's sheet already connected. While a sheet is connected, Team races keeps it in its own address too, and `team.webmanifest` has no `start_url`, so a Home Screen app added from there starts at that address and opens connected (it has its own storage). The sheet's link is never in this code; anyone with the share link can see the team races, as with the sheet itself.
- The team sheet is read again every 5 minutes while Team races (or an entry made from it) is on the screen, and when you come back to the app. An entry already started follows the changes and says who was added or removed; who goes, phones, the signature and your own changes stay. Nothing is redrawn when nothing changed, and without signal the screen stays as it was.
- Live FIS points (`live/`): the FIS races from yesterday to the day after tomorrow, with every racer's FIS points, official or worked out with the FIS rules.
- Place by birth year (`place/`): a racer's place in the world among those born in the same year, the best racers of a country for one or more birth years, and a country ranking (average of the three best). It reads `live/points.json`, so it follows the newest FIS points list by itself.
- In English, Polish, German, Italian and French: the buttons on the menu switch the whole app (`lang.js`, `i18n.js`, `compare/i18n.js`). The PDF stays in English, like the official form; the training diary is in English and Polish.
- The FIS calendar for the entry form is checked every hour for the next two weeks, and in full with the FIS list twice a day (`.github/workflows/refresh.yml`, `tools/refresh.py`).
- The races on now are read again about every 15 minutes, every race of those days every few hours, and the FIS points list twice a day (`.github/workflows/live.yml`, `tools/live_races.py`, `tools/live_points.py`).

Everything runs in the browser. Answers are saved only in the user's own browser. Not affiliated with FIS.
