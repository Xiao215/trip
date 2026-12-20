# Trip Planner · 旅行手账与行程规划

Data-driven, multi-trip itinerary planner (`?trip=<slug>#all`) with bilingual Chinese/English switch (中文 / EN in the sticky bar). In Chinese, place names show in Chinese and hovering one shows its local spelling; in English, the whole page is English and place names are written the way signs and maps show them. The chat answers in the page's language.

A currency menu next to the language switch shows every price in the local currency as written (ISK, NOK, SEK, DKK, €) or converted to CAD, CNY or USD with the latest rates from [open.er-api.com](https://open.er-api.com) (cached for 12 hours, with a fallback in `trip.json` under `fx`). Hover a converted price to see the original.

What's on it: an overview (route ribbon, 4-week calendar with how full each day is, route legs), one day at a time (forecast or July normals, sunrise and sunset, transport and outdoor totals, the day's pace, what to bring, the timeline), a Google map that shows whatever you open (on phones it opens inside the stop you tap), booking cards grouped into "do now", "opens later" and "booked" (days and calendar cells flag anything still unbooked); a day card lists only the bookings you make a few days ahead (badge 提前几天, N 天 or up to 2 周), under 提前几天订, since stays and flights are booked long before, checklists, a shared expense log (账本), plus a floating chat assistant (Ctrl/⌘+K) that knows the plan, searches the web and answers in Chinese.

The expense log (账本 tab) is one shared ledger for the group: add the people, then log each expense with who paid and who shares it, in any currency. It totals spending by category, shows each person's balance and the fewest transfers to settle up, in the currency picked in the top bar (CAD when that's "local"). It lives on the backend in `expenses.json` in the Pi's data folder (back it up) members only, like the chat. Each device keeps the last copy it saw, so the log still reads with no signal, and anything added offline waits on that device and syncs once the backend answers again. The assistant can read it too ("who owes whom?", "how much have we spent on fuel?"), and it can log expenses: tell it ("I paid 2,400 ISK for gas, split four ways") or attach a photo of a receipt with the 📷 button in the chat (it offers the camera or the photo library; pasting or dropping an image works too). It reads the shop, total, currency and date, and proposes the expense as a card; it goes in the log only when someone presses 确认记账. Photos are shrunk on the phone before they're sent, only go to the AI with that one question, and only a small thumbnail stays in the conversation.

The plan is live: it's kept on the backend, and the chat assistant can change it. Tell it in plain words ("we booked the Odda stay, 3,200 NOK for both nights", "this Flåm hotel looks good https://… add it to the Flåm stay", "swap 7/12 for whale watching in Húsavík") and it proposes the change as a card in the chat: what changes where, before → after. Nothing changes until someone presses 确认修改 (Approve) on it; 先不改 (Not now) drops it. Bigger changes (moving or dropping stops, changing where you sleep, reshaping days) it talks through first, then proposes. Once approved, everyone's page shows the change within a minute, or at once for whoever approved it. Each change says who approved it (the signed-in member's name), and "撤销" (undo) puts any change back, again through a card. A booking it marks booked shows as booked for everyone (ticks you set yourself stay on your device). The assistant lives behind the 问助手 (Ask) button, or Ctrl/⌘+K: it opens a side panel with the current conversation; + starts a new one and ‹ lists all of them (kept on this device, the latest 30), and while it works it shows what it's looking at (web searches, the parts of the plan it read) in a line you can expand. Closing the panel doesn't stop an answer; the button says when a reply came in or a change is waiting for approval. How it works: the page loads the plan from the backend (`/api/plan`; a page in Chinese asks for it without its English, `?en=0`, about half the download, and fetches `/api/plan/en` in the background afterwards; the download gives up only if it stalls for 15 seconds, and the lock screen says which step failed), falling back to the copy it saw last and then to the copy published with the site, so it still opens offline. The assistant reads the exact JSON of a part, then proposes small edits (set, insert, remove on paths like `bookings/odda-stay/cost`); before showing the card the backend checks them against the plan's existing shape and requires English for any new Chinese text. It applies them only when someone approves (`POST /api/plan/proposals/{id}`), keeps the version before each change for undo, and commits the live plan back to `docs/` on GitHub every 15 minutes when it changed. The plan is public (GitHub Pages and the repo are), so the assistant won't write confirmation numbers, passport numbers or other private details into it.

Each day gets a pace, 轻松 / 适中 / 很满 (easy / moderate / full), shown as three bars on the calendar, the day strip and the day card. It's worked out from the plan: hours driving (buses, trains and ferries count about half), hours on foot, how long the day runs, and early starts or late finishes. The day card says why ("7 h driving · leave 05:30") and flags a run of full days, and the overview names the longest run. To override a day, add `"pace": 1`–`3` and an optional `"paceNote"` to it in `trip.json`.

The day card also lists what to bring (带上), worked out from the day: licence and a physical card when a new rental car starts, a power bank in the carry-on on flight days, boots and snacks for long walks, swimsuit when a stop is a swim, hot pool or sauna (by its name or verb, not a beach mentioned in passing), a waterproof at waterfalls whose stop says you get wet (walk-behind, spray), gloves and sunglasses for glacier walks, and rain or warm layers once the forecast says so. It leaves out what you'd carry anyway, like the passport. Add your own with `"bring": ["..."]` on a day. Tapping an item ticks it off on that device.

The site works offline once it's been opened (`docs/sw.js`): the page, the plan, the last forecast and exchange rates come from the device when there's no signal, and an orange bar says so. Photos are kept once seen, and 准备 → 离线使用 (Prep → Offline use) downloads all of them ahead of time (about 35 MB). Google Maps and the chat still need a connection.

**Access & privacy (accounts and trip members):** the site's code is public (GitHub Pages), while each trip's plan, expense ledger and private files live only on the Pi.

- **Who can see what.** Each trip is `public-itinerary` (the default) or `private` (`scripts/plan.sh set-visibility <slug> public-itinerary|private`).
  - On a `public-itinerary` trip, anyone with the link sees the itinerary without signing in: Overview, the daily timeline, Guides and Photos. The backend strips `bookings`, `prep`, `entry` (passport/visa profiles), `budget`, `chatSuggestions` and any nested `private` fields before sending it. Google Places is cached-only for guests, and the ledger, chat, vault and plan edits answer `401`. The page hides 准备 (Prep), 账本 (Ledger) and 问助手 (Ask), and says it's a shared itinerary.
  - A `private` trip shows only a sign-in card until a member signs in.
- **Signing in.** Members sign in with Google (the 登录 / Sign in button in the top bar, or the card on a private trip). The page sends Google's ID token to `POST /api/auth/google`; the backend checks it with `google-auth` (signature, audience = `GOOGLE_CLIENT_ID`, issuer, expiry, verified email) and returns its own login token, good for 90 days and renewed as it's used. The page keeps that token in `localStorage` (`nt-session`, shared by every trip) and sends it as `Authorization: Bearer …`. Accounts and sessions live in `data/auth/` (only a hash of each token is stored). Signed in, the top bar shows your photo and first name; its menu has the 同行人 / 公开视图 (member / public view) switch, the public link and Sign out. Inside in-app browsers (WeChat, Instagram, …), where Google refuses to sign in, the card says to open the page in Safari or Chrome and offers to copy the link.
- **Trip members.** Each trip has its own list in `members.json` in its data folder, with the role `owner` or `member`. A signed-in account that isn't on the list sees only the public itinerary (or "not a member" on a private trip). People join in two ways:
  - An owner adds their email: `scripts/plan.sh add-member <slug> <email> [owner|member]`, or Members in the top-bar menu. They become a member the first time they sign in with that Google account.
  - An owner sends an invite link: Invite someone in the menu, or `scripts/plan.sh invite <slug> [days]`. The link is `?trip=<slug>#invite=<token>`; it's valid 14 days for up to 10 people, the page removes the token from the address bar at once, and opening it asks the person to sign in and then adds them.
  - `scripts/plan.sh members <slug>` lists them; `remove-member` takes someone off. A trip always keeps at least one owner.
- **Names come from accounts.** Plan approvals, expenses someone logs, and the "asked by" the assistant sees all use the member's name from the server, not whatever the page sends.
- **Private booking vault (members only):** inside each booking card on the 准备 (Prep) tab, members can keep exact confirmation/PNR codes, paid amounts, hotel/pickup addresses, check-in/door codes, cancellation deadlines, private notes, and uploaded PDF/image vouchers and receipts (up to 10 MB each). These live apart from `trip.json` under `data/private/` (or `data/trips/<slug>/private/`) on the Pi, are only served to members, are backed up by `trip-backup.timer`, and the member-only assistant can read them with `read_booking_details`.
- **Old shared codes.** While `LEGACY_ACCESS_CODES` is on (the default), a trip's old access code (`access.code`, `ACCESS_CODE_<SLUG>`, or `ACCESS_CODE` for the default trip) and its `#key=` links still unlock it, so nobody is locked out during the move. Once everyone has signed in, set `LEGACY_ACCESS_CODES=off` in `.env`.
- **Google sign-in setup (once).** In Google Cloud Console, create an OAuth client of type "Web application" with authorized JavaScript origins `https://xiao215.github.io`, `http://localhost:8001` and `http://127.0.0.1:8001`. Configure the consent screen as External, with only the basic `openid`, `email` and `profile` scopes, and set it to **In production**: these scopes need no Google review, while "Testing" lets in only test users you list. Put the client ID in `.env` as `GOOGLE_CLIENT_ID`; the page reads it from the backend.
- **Testing locally without Google:** run the backend with `AUTH_DEV_FAKE=1` and open the page from `localhost`. The sign-in card then has a test field that signs in as any email. The backend refuses it unless the request's host is `localhost`; never set it on the Pi.

The forecast comes from [Open-Meteo](https://open-meteo.com/) (free, no key) and appears about 16 days before each day; until then the day shows typical July temperatures. Sunrise and sunset are calculated on the page.

```
docs/                 static site (code only, no trip data), served by GitHub Pages
  index.html          page shell, map column, assistant button and panel
  sw.js               offline copy (service worker)
  styles.css
  trip.json, i18n/    a local copy of the plan from scripts/plan.sh pull, for editing (gitignored, never committed)
  app.js              overview, day view, pace, what to bring, names switch, Google map, bookings + checklists, expense log, live plan updates
  chat.js             trip assistant: the panel, its steps and approval cards
  config.js           backend URL + Google Maps key
backend/
  server.py           FastAPI + Claude API, streams answers; serves the live plan and the assistant's tools to change it; stores the expense log
  plan.py             the live plan: checks, history, undo, replacing it with a version edited on a laptop
  .env                secrets (not committed)
scripts/
  build_routes.py     regenerates the drive lines in trip.json
  plan.sh             pull the live plan from the Pi to edit it, push it back
deploy/                the backend's systemd unit on the Pi, and the 15-minute backup timer
scripts/pi-setup.sh   one-time setup on the Pi; scripts/pi-update.sh   what each deploy runs;
scripts/pi-backup-plan.sh   commits the Pi's data folder (plan, expenses) to a git history on the Pi
```

## Edit the plan

Usually you just ask the chat assistant (see above). To edit the file by hand, or to change many things at once:

The plan is never committed: it lives only on the Pi. With ssh access to the Pi:

1. `scripts/plan.sh pull` copies the live plan into `docs/trip.json` and `docs/i18n/en.json` (both gitignored). Pull right before editing, so you have the chat's latest changes.
2. Edit them (and run `scripts/build_routes.py`, `scripts/i18n_strings.py` as needed).
3. `scripts/plan.sh push "what changed"` uploads it. The backend checks it (shape, place ids, English for every Chinese string, the assistant can read it) and refuses it with the reasons if not. The version it replaces stays in the history, so asking the assistant to undo that change brings it back. The upload goes from the Pi itself with the admin token in `data/admin.token`, which never leaves the Pi.

The plan's format (`docs/trip.json`):

- `places`: `{"gullfoss": {"zh": "黄金瀑布", "local": "Gullfoss", "en": "Gullfoss", "ll": [lat, lon]}}`. Write `[[gullfoss]]` anywhere in text (titles, bodies, tips, bookings) and the page renders it as 黄金瀑布 (hover: Gullfoss) or Gullfoss.
- `legs`: the overview segments, `{"c": "no", "from": "2027-07-16", "to": "2027-07-20", "title": "...", "draft": true}`.
- `days`: one entry per planned date. Dates with no entry show as 规划中 (being planned).
  - Stops: `{"t":"stop", "place", "start":"HH:MM", "end", "kind", "name", "verb", "body", "facts", "tips"}`. Times are optional.
  - Moves: `{"t":"move", "mode":"drive|flight|ferry|train|bus|walk", "path":[place ids], "start", "end"}` or `"mins"` instead of times.
  - Optional extras: `"options": [...]` on a day holds things left out of the plan, kept for spare time. Each is `{"after": place id of the stop it follows, "place", "name", "kind", "start", "end"` (or `"mins"`), `"body", "facts", "tips", "why"` (why it isn't in the plan), `"in"` and `"out": {"mode", "mins", "path":[from, to], "note"}}`. The day view shows them as one folded "可选 · N" line after that stop (at the end of the day without `after`); opening it shows each as a card with its time, travel there and back, and details. They never count toward the day's pace, map or drives. The assistant adds them the same way.
  - Walking routes: consecutive segs (stops and the walk moves between them) that share a `"group"` name, e.g. `"group": "市中心步行一圈"`, fold into one row in the day view: the name, the time it all takes, the number of stops, the walking in total (a walk's `km`, or the straight line plus a quarter) and the stops as a little route. Opening it lists the stops and walks; each stop opens on its own as usual.
  - Place stories: `places.<id>.story` is a list of `[label, text]` pairs (label `历史`, `冷知识` or `名字的来历`), shown under 背景和小知识 in that stop's details.
  - Deep dives: `places.<id>.guide` is the long article on that place's 风物 (Guide) page, a list of `[heading, text]` with paragraphs in `text` separated by a blank line, and `places.<id>.guideSrc` its sources as `[title, url]`. The guide page shows it instead of the story (the day view keeps the short story). It's left out of the chat's prompt, which reads it with read_plan when asked. The page doesn't download the articles with the plan either: `/api/plan` sends each place's chapter headings (`guideToc`) and a version hash (`guideV`) instead, and the page fetches the article with its English from `/api/guide/<id>?v=<guideV>` when that page opens, keeping it in the browser's cache (`nt-guides`) until the article changes; Prep → Offline access can save all of them before the trip. A local preview of `docs/trip.json` has the articles in the plan itself.
- `kinds`, `countries` (colour, time zone, July normals; optional `driveRules: [...]` shown in a long drive's details and `roadUrl` for its 路况 button), `bookings`, `prep`, `sources`.

### Card extras

All optional; add them only where they help. Text in them is ordinary Chinese with its English in `en.json`, like the rest of the plan.

- On a place or a stop (the stop's own wins; a place's never shows on a city's place or on start/stay rows):
  - `era: [[year, label], ...]`: a one-minute timeline under the stop's text (一分钟时间线). Good for a church, castle or old market hall; most stops don't need one.
  - `look: [[what, more], ...]`: things to look for once there (现场看点).
  - `hook`: one line that replaces a sight's verb on its ticket.
  - `rules: [...]`: house rules in the info panel (services, photos, dress).
  - `notice`: check before going (a closure). It sits at the top of the info panel and puts 先确认 on the ticket.
  - `safety: [[title], ["g"|"y"|"r", label, text], ..., [note]]`: a red hazard box at the top of the details, with warning lights. Only for real hazards (Reynisfjara).
- A stop with a booked time slot (tour, timed entry, sauna, kayak) becomes an experience ticket: `slot` (HH:MM, on the stub with the price), `checkin`, `meet` (a dashed "add it once booked" until set), `incl: [...]`, `bring: [...]` (also added to the day's 带上), `minAge`.
- A meal: `dishes: [{n, local, price, img, by, lic, page, must}]` (dishes with a licensed Wikimedia Commons photo of the dish show as cards, the rest as the menu list), `hours`: seven entries Monday to Sunday (`"11:00-15:45"`, several joined with commas, `null` closed, `""` unknown), checked against the day and the arrival time (营业中 / 当天休息 on the ticket), `order` (how ordering works), `say: [local words, meaning]` (a line to show the staff).
- A hike: `cps: [[label, km from the start, minutes from the start, note, "p"|"w"|"v"], ...]` checkpoints (car park, stream crossing, viewpoint), with the latest turn-back time worked out from the stop's end time.
- A drive: `roads: ["41", "1"]`, `gravel` (km, or `true`), `fuel` (where to fill up), `toll`, `wp: [[km, label, note, "fuel"|"gravel"|"warn"], ...]` waypoints. Without them, the road numbers, gravel, fuel, car ferries, tolls and tunnels are read out of the drive's note (clauses about an alternative or something avoided don't count). Road shields and fuel/gravel marks go on the drive's line; a day with two or more drives and 60 km or more gets a 路况 strip under the time bar (each drive's share of the distance, gravel hatched, a pump where you can fill up; tap one to open it).
- A train, bus or ferry: `line`, `fare`, `valid` (minutes a ticket lasts), `app`, `alight`. Fare and transfer window are read out of the note when missing ("单程票 24 DKK，75 分钟内…换乘") and show as a pill on the line; opened, it lists how to buy, how long to change and where to get off. A ferry or long train can add `board: [[time, label, note, "cut"|"see"], ...]` key times (`"09:30+1"` is the next day) and `cabins: [[name, price, note], ...]` (a note marks the one to book).
- Any stop with a paid car park whose time limit (`…/4 小时` in a 停车 fact) is within 30 minutes of the time there, or under it, gets a 停车时间 warning.
- A booking's `"days": ["2027-07-06", ...]` are the dates it's for (nights for a stay, the pickup day for a car). Those days show it in their day card, booked or not, and the calendar marks days with anything still unbooked.
- `entry`: visa and entry steps per passport, shown on the prep tab once a visitor picks theirs (saved on that device). Profiles are `ca` (Canadian passport) and `cn-ca`, `cn-uk`, `cn-cn` (Chinese passport, by country of residence). A booking with `"who": ["cn-ca"]` or `["ca"]` only shows for those passports (`"cn"` would mean every Chinese passport).

### Photos

Scenic stops show up to three photos from [Unsplash](https://unsplash.com) (`places[id].photos`), each checked by eye against reference photos of the place before it's added. They load straight from Unsplash's image servers and every one credits the photographer and Unsplash. Stops still waiting for photos show a grey 照片待定 / Photo TBD tile.

### English text

The English page reads `docs/i18n/en.json`, a map from each Chinese string in `trip.json` to its English version (interface strings live in `UIEN` in `app.js`). After editing the plan, list what still needs translating:

```bash
python3 scripts/i18n_strings.py
```

It writes the untranslated strings to `plan/i18n-todo.json` (not committed). Until a line is translated, the English page shows it in Chinese.

### Routes

After changing where a drive starts or ends, rebuild the route lines (free OSRM service):

```bash
python3 scripts/build_routes.py
```

## Run the backend

The backend runs on the Raspberry Pi (`ssh pi`), set up like the Pi's other services, and nothing runs on the Mac:

- It's the user service `trip` on `127.0.0.1:8791`, public through Tailscale Funnel at `https://pi.tail3d8516.ts.net/trip` (the address in `docs/config.js`).
- The chat answers through cli-bridge on the Pi (`ANTHROPIC_BASE_URL=http://127.0.0.1:8787`), so it uses the Claude Code sign-in there, not an API key.
- Everything lives in `~/services/trip`: `repo` (a checkout of `main`), `.venv`, `.env` (settings and secrets, from `backend/.env.example`) and `data` (the expense log and `plan/`: the live plan, its change history and the versions kept for undo; plus `trips/<slug>/` for additional trips; back this folder up).
- The user timer `trip-backup.timer` runs `scripts/pi-backup-plan.sh` every 15 minutes: when anything in `data` changed, it commits it to a git history in `data` itself (nothing goes to the public repo). Set `BACKUP_REMOTE` in `.env` to a private repo to also push it off the Pi.
- **Deploys are automatic:** it's listed in `~/services/services.json`, so pi-dash checks GitHub every 5 minutes. When `main` has new commits, pi-dash pulls them, runs `scripts/pi-update.sh` (Python packages, systemd units, restart) and health-checks it. The page itself is on GitHub Pages and updates on push too.

Useful commands on the Pi:

```bash
journalctl --user -u trip -f
```

```bash
systemctl --user restart trip
```

To set it up on a fresh Pi, put the `.env` in `~/services/trip/.env`, then run (safe to run again):

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Xiao215/trip/main/scripts/pi-setup.sh)
```

## Google Maps

Without a key the page uses Google's basic embedded map: one day's drive at a time (opening a stop shows the drive from the day's start to it, with the red pin on it), and a country view on the overview. With a key (Maps JavaScript API, restricted to `https://xiao215.github.io/*`, `https://pi.tail3d8516.ts.net/*` and `http://localhost:8001/*`) you get every drive on real roads, flights as great circles, numbered stop pins and where-you-sleep pins for the whole month; opening an event shows only that event: a move shows its own line and the stops at its ends, a stop shows the move that gets you there (for a day's first stop after an overnight ferry, that ferry), and an open walking route shows just its walks and stops; closing it, or 全天, brings back the whole day. Paste it into `googleMapsKey` in `docs/config.js`.

## Local testing

```bash
python3 -m http.server 8001 --directory docs
```

Then open `http://localhost:8001/?api=http://localhost:8791` to point the chat at a backend you run yourself with `cd backend && uv run python server.py` (it needs a `backend/.env`; its data files and live plan go in `backend/`). The backend also serves the site itself at `http://localhost:8791/`.

## Host multiple isolated trips (`?trip=<slug>#all`)

There is **no public dashboard or trip catalog** in `docs/config.js` or on screen — travelers only ever see the specific trip link shared with them, and each trip has its own member list, storage namespace, AI chat, and expense ledger (one Google sign-in works across all of them):

- **Direct per-trip links**:
  - `https://xiao215.github.io/trip/?trip=nordic-2027#all` (or `http://localhost:8001/?trip=nordic-2027#all` locally)
  - `https://xiao215.github.io/trip/?trip=japan-2028#all`
  - Opening bare `/` without `?trip=` lists the trips on the backend (`GET /api/trips`: title, dates and countries only, plus your role on the ones you're a member of when signed in), soonest first. Put `"hidden": true` in a trip's `trip.json` to leave it off the list (its direct link still works).
- **Create a new trip on the same Pi and invite people**:
  1. Prepare the new trip locally in `docs/trips/<slug>/trip.json` and `docs/trips/<slug>/i18n/en.json` (`docs/trips/` is gitignored so private plans never go to GitHub):
     ```bash
     python3 scripts/i18n_strings.py japan-2028
     python3 scripts/build_routes.py japan-2028
     ```
  2. Push the trip to the Raspberry Pi (`server.py` serves `/t/<slug>/api/...`, each trip with its own member list), make yourself its owner, and choose who sees it:
     ```bash
     scripts/plan.sh push "Initial Japan plan" japan-2028
     scripts/plan.sh add-member japan-2028 you@gmail.com owner
     scripts/plan.sh set-visibility japan-2028 private          # or public-itinerary (the default)
     scripts/plan.sh list                                      # inspect all live trips on the Pi
     ```
  3. Sign in at `https://xiao215.github.io/trip/?trip=japan-2028#all`, then use Invite someone in the top-bar menu (or `scripts/plan.sh invite japan-2028`) and send the link to the group. No edits to `docs/config.js` needed.
- **Optional serverless static trips (zero backend needed)**:
  1. Commit `docs/static/<slug>/trip.json` + `docs/static/<slug>/en.json`.
  2. Add `"<slug>": { planUrl: "static/<slug>/trip.json", i18nUrl: "static/<slug>/en.json" }` under `staticTrips` in `docs/config.js`.

### Automatic UI derivation & optional `trip.json` overrides

Everything on screen adapts automatically to `trip.json`, with optional fields when you want manual curation:

- **Brand, page `<title>`, & nav tabs**: Derived from `title` / `titleEn` (or optional `brand` / `brandEn`). Nav tabs (`风物 Guide`, `影像 Photos`, `准备 Prep`) hide automatically if a trip has no stories, photos, or prep/booking items.
- **Highlights carousel (`#jewelsSec`)**: Auto-curates up to 13 scenic stops chronologically across all visited countries. Override with `"highlights": [["place_id", "中文短注", "English caption"], ...]` or per-stop/place `"tagline"`.
- **City & landmark guides (`#guide`)**: Any place with `"isCity": true` or a `"城市画像"` / `"City portrait"` story chapter becomes a city card with auto-computed visit dates and regional landmark stories. Override with `"guideCities": [{"id": "kyoto", "c": "jp", "from": "2028-04-05", "to": "2028-04-08"}]`.
- **Visas & passport profiles (`#prep`)**: Built dynamically from `entry.passports`, `entry.live`, and `entry.profiles` (supports any passport or residence keys, e.g. `"us"`, `"ca"`, `"cn-us"`), or hidden automatically when `entry` is omitted.
- **Currencies, climate & telemetry**: Local currencies resolve automatically for 75+ ISO country codes (or `countries.<id>.currency`), climate normals use each day's actual month (`Typical April`, `Typical October`, etc.), and latitude/daylight tiles adapt to northern, southern, or mid-latitude routes. Override cost estimates with `"budget": { "currency": "USD", "categories": [{"k": "fly", "zh": "往返机票", "en": "Flights", "lo": 900, "hi": 1300}, ...] }`.
- **Assistant starter prompts**: Generated from your route's hikes/drives, unbooked stays, travel month, and countries, or overridden via `"chatSuggestions": { "zh": [...], "en": [...] }`.
- **Local multi-JSON preview**: Test another JSON locally without replacing `docs/trip.json` via `http://localhost:8001/?plan=japan.json&i18n=i18n/japan-en.json`.

## Host the frontend

GitHub Pages serving `docs/` from `main`, at `https://xiao215.github.io/trip/`.
