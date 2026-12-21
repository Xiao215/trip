# The trip plan format

A trip is two files in `docs/trips/<slug>/` on your laptop (gitignored), uploaded with `scripts/plan.sh`:

- `trip.json`: the plan.
- `i18n/en.json`: its English, `{"中文原文": "English", ...}`. Each key is an exact Chinese string from the plan. A plan written only in English needs no `en.json`, and its 中文 view shows the same English.

[`examples/lisbon-weekend/`](examples/lisbon-weekend) is a small complete trip that uses the common fields; copy it to start. The page works out everything else from the plan: the brand and tabs, the highlights, city guides, currencies, climate labels, what to bring, the assistant's starter questions. Every field below marked *optional* can be left out.

**How the server checks a plan.** It checks every upload (`plan.sh new`/`push`) and every change the assistant makes, and refuses one with the reasons when:
- a required top-level field is missing (`title`, `dates`, `countries`, `places`, `days`);
- a `[[place]]` or a place id isn't in `places`;
- a day is outside `dates` or out of order;
- two items share an id;
- a piece of Chinese text has no English in `en.json`.

After the first upload, the plan's own shape is the rule. A field that every record of a kind has (say, every booking's `cost`) is required on new ones too, and a field nothing uses yet must be one the page knows (`EXTRA` in [`backend/plan.py`](backend/plan.py)).

## Text and place links

- `[[place-id]]` anywhere in text (titles, bodies, tips, bookings) shows the place's name: in Chinese with its local spelling on hover, or as written locally on the English page. A country id works too (`[[pt]]`).
- `**bold**` and `[label](https://…)` links work in body text and tips.
- Times are `"HH:MM"` (24-hour, the local time of the day's country). Dates are `"YYYY-MM-DD"`.

## Top level

| Field | |
| --- | --- |
| `title`, `titleEn` | the trip's name. `titleEn` is optional when `title` is English |
| `eyebrow`, `lede` | *optional* the line above the title, and the summary paragraph |
| `dates` | `{"start": "2027-05-14", "end": "2027-05-15"}`: the first and last day |
| `homeTz` | *optional* the group's home time zone (e.g. `"America/Toronto"`), for the countdown and the assistant's clock |
| `currencies` | *optional* the group's own currencies, e.g. `["CAD", "CNY"]`: the choices in the currency menu (with USD and EUR), and the first one is what the ledger settles in. Default `["USD"]` |
| `countries` | the countries visited, by id (below) |
| `places` | every place the plan mentions, by id (below) |
| `kinds` | the kinds of stop and their labels, e.g. `{"visit": "景点", "food": "吃饭", "hike": "徒步", "stay": "住宿", "start": "出发"}` |
| `legs` | the route's stretches on the overview (below) |
| `days` | one entry per planned date (below). Dates without one show as "being planned" |
| `bookings`, `prep`, `entry` | *optional* the Prep tab (below) |
| `sources` | *optional* `[[title, url], ...]` shown at the bottom |
| `footnote` | *optional* a closing note under the sources |
| `conditions` | *optional* `[[title, text], ...]` notes the assistant always keeps in mind (a new tax, a closure) |
| `fx` | *optional* fallback exchange rates for offline use: `{"base": "USD", "date": "2026-10-05", "rates": {"USD": 1, "EUR": 0.89}}`. The page fetches live rates when online |
| `budget` | *optional* the cost estimate on the overview: `{"currency": "USD", "categories": [{"k": "fly", "zh": "往返机票", "en": "Flights", "lo": 900, "hi": 1300}, ...]}` |
| `highlights` | *optional* the overview's highlight stops instead of the automatic pick: `[["place-id", "中文短注", "English caption"], ...]` |
| `guideCities` | *optional* the Guide tab's cities instead of the automatic pick: `[{"id": "kyoto", "c": "jp", "from": "2028-04-05", "to": "2028-04-08"}]` |
| `chatSuggestions` | *optional* the assistant's starter questions: `{"zh": [...], "en": [...]}` |
| `brand`, `brandEn` | *optional* the short name in the top bar (default: the title without its year) |
| `hidden` | *optional* `true` leaves the trip off the server's trip list (its link still works) |
| `airlines`, `transitOps`, `airports` | *optional* add to the page's built-in airlines, rail/metro/ferry operators and airport names (below) |
| `private` | *optional* on any object: members only, removed for guests |

## Countries

```json
"pt": {"zh": "葡萄牙", "local": "Portugal", "en": "Portugal", "color": "#2E7D5B", "tz": "Europe/Lisbon",
       "center": [38.72, -9.16], "zoom": 12, "climate": {"hi": 22, "lo": 14, "rain": 6}}
```

- The id is the ISO country code in lowercase. It also picks the local currency; set `"currency": "EUR"` to override it.
- `tz` is an IANA time zone.
- `center` and `zoom` set the map's view.
- `climate` holds the typical high and low (°C) and rainy days for the trip's month, shown before a forecast exists.
- *Optional:* `driveRules: [...]` is shown in a long drive's details, and `roadUrl` is a road-conditions site for its button.

## Places

```json
"castelo": {"zh": "圣乔治城堡", "local": "Castelo de São Jorge", "en": "São Jorge Castle", "ll": [38.7139, -9.1335]}
```

`ll` is `[latitude, longitude]`; get it right, since the map, routes, sunrise and weather use it. The id is lowercase letters, digits, `-` and `_`. All of these are *optional*:

- `isCity: true` makes it a city card on the Guide tab.
- `story: [[label, text], ...]` is the short background in a stop's details. Labels are things like `历史` (history), `冷知识` (fun facts) and `名字的来历` (origin of the name).
- `guide: [[heading, text], ...]` is a long article on the Guide tab, with paragraphs separated by a blank line. `guideSrc: [[title, url], ...]` lists its sources.
- `photos: [{"src", "w", "h", "author", "page", "license"}]` are photos from Wikimedia Commons or Unsplash (with `author_link`), always credited.
- `gid` is a Google place id, for opening hours and photos when the server has a Places key.
- `tagline` is a one-line caption in highlights.
- The card extras below (`era`, `look`, `hook`, `rules`, `notice`, `safety`) can go on a place as well as a stop.

## Legs

```json
{"c": "pt", "from": "2027-05-14", "to": "2027-05-15", "short": "里斯本", "title": "[[pt]] · [[lisboa]]", "wx": "lisboa", "body": "…"}
```

Each leg is one stretch of the route on the overview: its country, its dates, a short and a long title, the place whose weather it shows (`wx`), and a paragraph. *Optional:* `draft: true` marks it as still being planned, and `pay: [...]` adds notes on eating out and paying.

## Days

```json
{"date": "2027-05-14", "c": "pt", "title": "…", "short": "老城", "sub": "one-paragraph summary", "stay": "lisboa", "segs": [ … ]}
```

Each day has a date, the country it's in (`c`) and titles. `stay` is the place you sleep. `segs` is the timeline, in order: stops, the moves between them, and free time to wander. All of these are *optional*:

- `stayNote` is a note on the night, e.g. "same as last night".
- `tips: [...]` are tips for the whole day.
- `hero` is the place whose photo leads the day.
- `bring: [...]` adds to the day's what-to-bring list.
- `pace: 1–3` with `paceNote` overrides the worked-out pace (easy, moderate, full).
- `options: [...]` holds things left out of the plan, kept for spare time (below).

### Stops

```json
{"t": "stop", "place": "castelo", "start": "12:45", "end": "14:30", "kind": "visit", "name": "[[castelo]]",
 "verb": "城墙上看全城", "body": "…", "facts": [["门票", "€15"]], "tips": ["…"]}
```

- `kind` is one of your `kinds`; `start` and `end` are *optional*.
- `facts` holds label–value pairs and `tips` holds short notes.
- Use the kind `stay` for checking in and `start` for where a day starts.
- Consecutive stops and walks that share a `"group"` name fold into one walking-route row.

### Moves

```json
{"t": "move", "mode": "metro", "path": ["lis", "comercio"], "start": "10:30", "end": "11:10", "note": "…"}
```

- `mode` is one of `drive`, `flight`, `ferry`, `train`, `metro`, `tram`, `bus`, `walk` or `bike`.
- `path` lists place ids (or `[lat, lon]` points) from start to finish.
- Give either `start`/`end` or `mins`.
- `note` says how. Fares in it ("单程票 €3.10") become a price pill, and airline, operator and flight names become logos and badges.
- `km` and `geom` (the line on the map) are filled in by `scripts/build_routes.py`.
- `trail` (*optional*) is a list of `[lat, lon]` points the line must go through, start to finish, for when the script draws the wrong way. On a train, metro or tram it lists the stations (board, any to pass or change at, get off); on a ferry, the quays; on a drive, the start, a point on the road to take, and the car park.

### Free time to wander

For a neighbourhood you'll walk around in no fixed order, use one `wander` entry instead of a chain of stops and walks. Anything with a set time, a meal, or a ticketed visit stays its own stop, with free-time blocks between them; `.claude/skills/plan-items/SKILL.md` has the full rules.

```json
{"t": "wander", "name": "闲逛 Alfama 和 Graça", "start": "14:30", "end": "19:10", "body": "…", "tips": ["…"],
 "picks": [{"place": "portas_sol", "why": "…"},
           {"place": "feira_ladra", "days": ["Tue", "Sat"], "hours": "09:00-18:00"}]}
```

- `start` and `end` are the free time. The next stop with a start time is where you have to be after it.
- `place` (*optional*) is the area itself, e.g. the old town: its photos lead the block, followed by one photo from each pick.
- `picks` are the places worth passing, all equal, listed in a sensible walking order from where you arrive to where you leave. `why` is one line on why it's worth it. `body`, `facts` and `tips` (*optional*) hold a place's details (history, directions, prices); they show when you tap it.
- `days` lists the only weekdays it's on (`Mon` … `Sun`). `hours` is when it's open, as `"HH:MM-HH:MM"`.
- The page puts the picks on the timeline in that order, with the walk between them, and the map draws the loop through them along the streets (run `scripts/build_routes.py` after changing the picks). Out on the day, it sorts them by walking time from where you are and says when to leave for the next stop. Members can tick off what they've seen, and everyone on the trip sees the ticks.
- `geom` (*optional*) is filled in by `scripts/build_routes.py`: the loop walked along real streets. Without it, or once it no longer fits the picks, the map draws straight lines between them.

### Optional extras on a day

`options: [...]` lists things left out of the plan, each one: `{"after": "<place of the stop it follows>", "place", "name", "kind", "start", "end" or "mins", "body", "facts", "tips", "why", "in": {"mode", "mins", "path", "note"}, "out": {…}}`.

- `why` says why it isn't in the plan.
- `in` and `out` say how to get there and back.
- They show folded after that stop and never count toward the day's pace, map or drives.

### Card extras (all optional)

Text in these is ordinary plan text, so Chinese text needs its English.

- **Any stop or place:**
  - `era: [[year, label], ...]` is a one-minute timeline;
  - `look: [[what, more], ...]` lists what to look for once there;
  - `hook` is a one-line ticket headline;
  - `rules: [...]` lists house rules;
  - `notice` is something to check before going (a closure);
  - `safety: [[title], ["g"|"y"|"r", label, text], ..., [note]]` is a hazard box. Use it only for real hazards.
- **A timed experience** (tour, timed entry, sauna): `slot` (HH:MM), `checkin`, `meet`, `incl: [...]`, `bring: [...]`, `minAge`.
- **A meal:**
  - `dishes: [{"n", "local", "price", "img", "by", "lic", "page", "must"}]`;
  - `hours`: seven entries Monday to Sunday (`"11:00-15:45"`, several joined by commas, `null` for closed);
  - `order` (how ordering works);
  - `say: [local words, meaning]`.
- **A hike:**
  - `cps: [[label, km, minutes, note, "p"|"w"|"v"], ...]` are checkpoints;
  - `trail: [[lat, lon], ...]` are waypoints, and `scripts/build_trails.py` draws the real trail through them.
- **A drive:**
  - `roads: ["41", "1"]`, `gravel` (km or `true`), `fuel`, `toll`;
  - `wp: [[km, label, note, "fuel"|"gravel"|"warn"], ...]`.

  Without them, road numbers, gravel, fuel, tolls and tunnels are read from the note.
- **A train, metro, tram, bus or ferry:**
  - `line`, `fare`, `valid` (minutes a ticket lasts), `app`, `alight` (the stop to get off at), and `op` (an operator id, when the note doesn't name one);
  - a long trip can add `board: [[time, label, note, "cut"|"see"], ...]` (`"09:30+1"` is the next day) and `cabins: [[name, price, note], ...]`.

## Bookings, checklists and entry (the Prep tab)

```json
"bookings": [{"id": "castle-tickets", "days": ["2027-05-14"], "what": "[[castelo]]门票", "for": "5/14 下午",
              "when": "提前几天", "badge": "几天", "cost": "€15", "summary": "…", "key": [["开放", "09:00–21:00"]]}]
```

- `days` are the dates a booking is for (nights for a stay). Those days show it, and the calendar flags days with anything unbooked.
- `when` and `badge` say when to book it.
- *Optional:*
  - `booked: true`;
  - `hot: true` (do it now);
  - `opens` (when booking opens);
  - `links: [[label, url], ...]`;
  - `tip`;
  - `who: ["ca"]` (only for those passports).
- Confirmation numbers and tickets don't go here. Members keep them in the booking's private files on the page.

```json
"prep": [{"id": "docs", "title": "证件", "items": [{"id": "docs-1", "t": "护照", "more": "…"}]}]
```

Each list is a checklist; every item needs a unique `id`, since ticks are saved by it.

`entry` *(optional)* holds visa and entry steps per passport:

```json
{"passports": {"cn": "中国护照", "ca": "加拿大护照"}, "live": {"ca": "加拿大", "cn": "中国"},
 "profiles": {"cn-ca": {"visa": true, "head": "…", "sub": "…", "steps": [{"id", "t", "more", "when", "hot", "booking"}]}}}
```

A visitor picks their passport and where they live, and sees the matching profile (`<passport>-<residence>`, or just `<passport>`).

## Airlines and transit operators

The page knows common airlines (by flight number or name in a flight's note) and a set of rail, metro, tram and ferry operators, each matched only where it runs. To add your own:

```json
"airlines": {"TP": {"name": "TAP Air Portugal", "color": "#00A651", "badge": "TP", "pattern": "\\btap\\b|葡萄牙航空"}},
"transitOps": {"CARRIS": {"name": "Carris 电车", "enName": "Carris Tram", "badge": "28", "color": "#F4C20D",
               "mode": "tram", "pattern": "carris|电车", "box": [[38.68, -9.25, 38.80, -9.08]], "vehicle": ["有轨电车", "streetcar"]}},
"airports": {"LIS": {"zh": "里斯本", "en": "Lisbon"}}
```

- `pattern` is matched against a move's note, case-insensitive.
- `vehicle` *(optional)* `[中文, English]` names the ride when it isn't the mode's usual one (a funicular on `tram`, an S-train on `train`).
- `box` lists the areas where an operator runs, as `[[south, west, north, east], ...]`. Leave it out and the operator counts anywhere.
- A move can name its operator outright with `"op": "CARRIS"`.
