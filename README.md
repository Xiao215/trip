# Trip Planner · 旅行手账与行程规划

A trip page for a group: the day-by-day plan, a map, bookings and checklists, a shared expense ledger and an AI assistant that knows the plan and can change it. One site and one backend serve any number of trips, each at its own link (`?trip=<slug>#all`) with its own members. Everything about a trip comes from its plan file (`trip.json`), so **a new trip needs no code changes**: you write the plan, upload it with one command, and send the link.

The page is bilingual (中文 / EN in the top bar). Plans are written in Chinese with an English version of each line, or in English only.

- [Start a new trip](#start-a-new-trip): on a server that's already running
- [Who sees what](#who-sees-what)
- [Run your own copy](#run-your-own-copy): one-time setup of the site, the server and Google sign-in
- [TRIP_FORMAT.md](TRIP_FORMAT.md): every field of a plan
- [`examples/lisbon-weekend/`](examples/lisbon-weekend): a small complete trip to copy

## What's on a trip page

- **Overview:** the route, a calendar with how full each day is, the route legs and the highlights.
- **Each day:** the timeline (stops, and the moves between them by car, train, metro, tram, ferry, bus, bike, on foot or by air). It also shows:
  - the forecast from [Open-Meteo](https://open-meteo.com/) about 16 days out (typical weather before that), plus sunrise and sunset;
  - the day's pace (easy / moderate / full), worked out from the hours on the move and on foot;
  - what to bring, from what the day holds.
- **Map:** the whole trip, or what you opened, with the rest of that day faint around it. On a phone it stays pinned above the day's plan; drag its handle to resize it, or tap it to hide the map.
- **Guide and Photos:** stories and long articles about places, and photo galleries.
- **Prep:** bookings grouped into "do now", "opens later" and "booked", plus checklists and visa/entry steps per passport.
- **Ledger:** one shared expense log for the group, in any currency. It totals by category and shows each person's balance and the fewest transfers to settle up. It keeps working offline and syncs later.
- **Assistant** (Ctrl/⌘+K): answers questions about the plan, searches the web and reads receipts from a photo. It also changes the plan: tell it "we booked the hotel, €240" and it proposes the edit as a card. Nothing changes until a member approves it, and every change can be undone.
- **Currency menu:** shows prices as written, or converted into the group's own currencies (the plan's `currencies`).
- **Offline:** once opened, the page, plan, forecast and rates work without signal (`docs/sw.js`).

## Start a new trip

You need ssh access to the server (or the backend running on your own machine) and a `trip.env` at the top of the repo (copy [`trip.env.example`](trip.env.example)):

```
TRIP_SERVER=me@my-server.example.ts.net   # or "local" when the backend runs on this machine
TRIP_SITE=https://me.github.io/trip/
```

1. **Write the plan.** Copy the example and edit it, or ask Claude Code to write it (`/new-trip`, see below):

   ```bash
   cp -R examples/lisbon-weekend docs/trips/my-trip
   ```

   The slug (`my-trip`) is the trip's id in its link: lowercase letters, digits, `-` and `_`. `docs/trips/` is gitignored, so plans never land in the public repo. [TRIP_FORMAT.md](TRIP_FORMAT.md) describes every field.

2. **Check it.** This runs the server's own checks on your laptop and lists anything to fix:

   ```bash
   python3 scripts/check_trip.py my-trip
   ```

   To list just the Chinese text that still needs English, in `plan/i18n-todo-my-trip.json`, run `python3 scripts/i18n_strings.py my-trip`. To draw real roads, rails and walking paths on the map instead of straight lines:

   ```bash
   python3 scripts/build_routes.py my-trip
   ```

   To preview the page before uploading, serve `docs/` (see [Local development](#local-development)) and open `http://localhost:8001/?trip=my-trip#all`.

3. **Upload it and make yourself its owner:**

   ```bash
   scripts/plan.sh new my-trip you@gmail.com
   ```

   The server checks the plan first and refuses it with the reasons if anything's wrong: a missing field, a `[[place]]` that doesn't exist, Chinese without its English. Then it prints the trip's link.

4. **Open the link, sign in with Google and invite people** (Invite someone, in the menu under your name: a link for each friend, who can join without a Google account). That's it.

**Changing it later:** usually you just ask the assistant. To edit the file by hand, or change many things at once:

```bash
scripts/plan.sh pull my-trip
```

Edit `docs/trips/my-trip/`, then:

```bash
scripts/plan.sh push my-trip "what changed"
```

Pull right before editing, so you have the assistant's latest changes. The version you replace stays in the history, and the assistant can undo it.

**Other commands:**

| Command | What it does |
| --- | --- |
| `scripts/plan.sh list` | trips on the server |
| `scripts/plan.sh members my-trip` | who's on the trip |
| `scripts/plan.sh add-member my-trip <email> [owner\|member]` | they join the first time they sign in |
| `scripts/plan.sh remove-member my-trip <email>` | take someone off (someone who joined by link: the `l:…` id that `members` shows) |
| `scripts/plan.sh invite my-trip [days]` | print a group invite link (Google sign-in) |
| `scripts/plan.sh hotels my-trip` | hotels the group is choosing between, as JSON |
| `scripts/plan.sh add-hotels my-trip <file.json>` | add them to their nights, for members only (the same `id` replaces one) |
| `scripts/plan.sh remove-hotel my-trip <id>` | take one off |
| `scripts/plan.sh visibility my-trip [public-itinerary\|private]` | show or set who can see the plan |

### With Claude Code

This repo has a skill for it: in Claude Code, run `/new-trip` and describe the trip (where, when, who, what you want to do). Claude writes `docs/trips/<slug>/` in the plan format, checks it, previews it and, once you say so, runs `scripts/plan.sh new` for you. The skill is [`.claude/skills/new-trip/SKILL.md`](.claude/skills/new-trip/SKILL.md).

## Who sees what

The site's code is public (GitHub Pages). Each trip's plan, ledger, chats, files and member list live only on the server.

- **Visibility.** A trip is `public-itinerary` (the default) or `private`:
  - **`public-itinerary`:** anyone with the link sees the itinerary without signing in (overview, days, guide, photos). The server leaves out `bookings`, `prep`, `entry`, `budget` and anything under a `private` field before sending it. The ledger, assistant, private files and edits need a member.
  - **`private`:** only a sign-in card shows until a member signs in.
- **Members, and who can sign in.** Each trip has its own list of people, each one `owner` or `member`. Owners can invite people, remove them and switch the trip's visibility. People get on a list in three ways:
  - they open a **personal invite link** (Invite someone, in the menu under the owner's avatar) and type their name, with no Google account, so it also works inside WeChat. It works once, for 14 days;
  - an owner adds their email: Members in the menu under their avatar, or `plan.sh add-member`;
  - they open a group link and sign in with Google (the group link under Invite someone, or `plan.sh invite`; valid 14 days for up to 10 people by default).

  Open links are listed under Invite someone, where owners can copy them again or turn them off. A trip has one group link, and a friend one open link: asking again gives the same one, good for another 14 days.

  Only those people can sign in at all. A Google account whose email is on no trip's list on the server, and that holds no open invite, is refused at sign-in: the page shows "This account isn't on this trip" with that email and a button to use another account, and the server creates no account for it. Someone on another trip's list may sign in but sees only what a guest sees here.
- **People who joined by link.** Whoever opens a personal link first can use it, so send each one privately. There's no password behind these accounts: a lost login (a new phone, WeChat's browser versus Safari) comes back only through a new link to the same member. They can make one themselves (Sign in on another device, valid 1 day), or an owner can (the link icon beside their name, 14 days). An owner can't make one for someone who is also on another trip, since it would open that trip too. Removing them from their last trip deletes the account.
- **Names come from accounts.** Expenses, plan approvals and questions to the assistant carry the member's name from the server, not whatever a page sends.
- **Private files.** In each booking on the Prep tab, members can keep confirmation numbers, addresses, door codes and uploaded tickets or receipts (up to 10 MB each). They're stored outside the plan, in the trip's `private/` folder on the server, and the plan never holds them.
- **Hotel options.** Hotels the group is choosing between show under a day's timeline, with the price for the group, the free-cancellation date and a link to book. Only members see them, and they're kept in the same `private/` folder, not in the plan. In Claude Code, paste the links and say which night (`.claude/skills/hotel-options/SKILL.md`).
- **Signing in:**
  - Google's ID token goes to `POST /api/auth/google`. The server checks it with `google-auth` and returns its own login token, good for 90 days and renewed while in use. The page keeps that token in `localStorage` (`nt-session`, one sign-in for every trip) and sends it as `Authorization: Bearer …`.
  - Only a hash of each token is stored, in `data/auth/`.
  - A personal invite link goes to `POST /api/auth/link` with the name typed, and gives the same kind of login token. `members.json` holds only a hash of each link's token. The tokens of open links are in `invite_tokens.json` beside it, so owners can copy them again; the backup leaves that file out.
  - In in-app browsers (WeChat, Instagram, …), where Google refuses to sign in, the card (without a personal link) asks you to open the page in Safari or Chrome.

## Run your own copy

One-time setup: a fork of this repo for the site, a small always-on Linux machine for the backend (a Raspberry Pi works well), and a Google sign-in client.

1. **Fork the repo and turn on GitHub Pages:** Settings → Pages → deploy from `main`, folder `/docs`. The site will be at `https://<you>.github.io/<repo>/`.

2. **Create the Google sign-in client.** In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an OAuth client of type **Web application**. Set its authorized JavaScript origins to your site's origin (`https://<you>.github.io`), `http://localhost:8001` and `http://127.0.0.1:8001`. On the consent screen:
   - choose **External**;
   - keep only the basic `openid`, `email` and `profile` scopes;
   - publish it (**In production**). These scopes need no review from Google, while "Testing" lets in only the test users you list.

   The client ID isn't a secret.

3. **Set up the server.** On the machine, with [Tailscale](https://tailscale.com/) installed (Funnel gives it a public HTTPS address), run:

   ```bash
   TRIP_REPO=https://github.com/<you>/<repo>.git bash <(curl -fsSL https://raw.githubusercontent.com/<you>/<repo>/main/scripts/pi-setup.sh)
   ```

   The first run writes `~/services/trip/.env` from [`backend/.env.example`](backend/.env.example) and stops. Fill in:
   - `GOOGLE_CLIENT_ID`;
   - `ALLOWED_ORIGINS` (your site's origin);
   - `ANTHROPIC_API_KEY`, or `ANTHROPIC_BASE_URL` for a local Anthropic-compatible server.

   Then run it again. It installs the user service `trip` (port 8791) and a 15-minute backup timer, publishes the backend at `https://<machine>.<tailnet>.ts.net/trip`, and prints that address.

4. **Point the site at the server:** put that address in `apiRoot` in [`docs/config.js`](docs/config.js), the one file a copy edits, and push. Optionally add a Google Maps JavaScript key there (`googleMapsKey`, restricted to your site). Without one the page uses Leaflet maps.

5. **Write `trip.env`** on your laptop (see [Start a new trip](#start-a-new-trip)) and create your first trip.

**On the server:**
- `~/services/trip/data` holds every trip (`trips/<slug>/`: plan and its history, ledger, chats, private files, members) and the accounts (`auth/`). It's the folder to back up.
- `scripts/pi-backup-plan.sh` commits it every 15 minutes to a git history in the folder itself. Set `BACKUP_REMOTE` in `.env` to a **private** repo to also push it off the machine.
- To deploy new commits, run `git pull` in `~/services/trip/repo`, then `scripts/pi-update.sh` (it updates packages and units and restarts). Something like pi-dash can run this automatically.
- Logs: `journalctl --user -u trip -f`.

## Local development

```bash
python3 -m http.server 8001 --directory docs
```

Open `http://localhost:8001/?trip=<slug>#all`. With no backend running, the page reads the plan in `docs/trips/<slug>/`, which is enough to preview a plan.

To run a backend too, start it from `backend/` with `uv run python server.py`. It needs a `backend/.env`; set `ALLOWED_ORIGINS=http://localhost:8001` and `AUTH_DEV_FAKE=1`. Then open `http://localhost:8001/?trip=<slug>&api=http://localhost:8791#all`. A backend run this way also serves every trip in `docs/trips/` (with no members until you add them). With `AUTH_DEV_FAKE=1`, the sign-in card has a field that signs in as any email, and only from `localhost`. Never set it on a server.

To create a trip on that backend, use `TRIP_SERVER=local` and `TRIP_DIR=<the folder holding .env and data/>` in a settings file, named with `TRIP_ENV=<file>` when you run `scripts/plan.sh`.

## Repo layout

```
docs/                 the site (GitHub Pages): code only, no trips
  index.html, app.js  the page: overview, days, map, guide, photos, prep, ledger, sign-in
  chat.js             the assistant panel and its approval cards
  config.js           the backend's address and the optional Maps key
  sw.js               offline copy
  trips/<slug>/       plans pulled to this laptop for editing (gitignored)
backend/
  server.py           FastAPI: trips, plan, ledger, files, assistant (Claude API), sign-in
  auth.py             Google sign-in, accounts and trip members
  plan.py             the live plan: checks, history, undo
examples/             a sample trip to copy
scripts/
  plan.sh             create, pull, push and share trips
  check_trip.py       check a plan before uploading it
  i18n_strings.py     what still needs English
  build_routes.py     real roads, rails and paths on the map
  build_trails.py     real hiking trails for hikes that list waypoints
  pi-setup.sh         one-time server setup; pi-update.sh deploys; pi-backup-plan.sh backs up
deploy/               the systemd units
```
