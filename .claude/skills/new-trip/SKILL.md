---
name: new-trip
description: Create a new trip page from a description of the trip (where, when, who, what to do). Writes docs/trips/<slug>/trip.json and its English, checks it, previews it, and uploads it with scripts/plan.sh once the user says so. Use when the user wants to plan, start, set up or add a trip, or turn an itinerary they paste into a trip page.
---

# Make a new trip page

A trip is data only: `docs/trips/<slug>/trip.json` and `docs/trips/<slug>/i18n/en.json`. **Never change the site or backend code for a trip.** If the plan seems to need something the format can't say, tell the user instead.

Read these before writing:
- `TRIP_FORMAT.md` describes every field.
- `examples/lisbon-weekend/` is a complete small trip: copy its structure.

## 1. Get what you need

Ask only for what the user hasn't said, in one message:

- **Where and when:** the destinations, and the first and last date.
- **Who:** where they live, which gives `homeTz` and `currencies`; their passports, for `entry`, if they want visa steps.
- **Language:** Chinese with English (the default: Chinese in the plan, English in `en.json`), or English only (no `en.json`).
- **Shape of the days:** must-dos, pace, how they get around (car, trains, transit).
- **Slug and owner:** the trip's slug (suggest one, e.g. `lisbon-2027`), and the Google email that will own it.

## 2. Research, then write

- Use real places only. Look up each place's coordinates (`ll`, latitude first) and check them: the map, routes, weather and sunrise all use them.
- Look up opening hours, ticket prices and transit as of now. For flights, trains, ferries and buses, use the `transport` skill. Say "约 / about" for prices you aren't sure of, and add the pages you used to `sources`.
- Plan realistic days: travel times between stops, meals, check-in. Times are local to the day's country.
- Make every `[[id]]` and place id exist in `places`. Keep days in date order and inside `dates`, and keep every `id` unique.
- Give records of a kind the same fields. The first upload sets the plan's shape: a field that every booking has becomes required on new bookings.
- Write the trip's opening paragraph (`lede`) and each leg's text at a high level, as the `trip-overviews` skill describes: what the stretch is like and what to expect, not restaurants, clock times or flight details.
- Put each Chinese string's English in `en.json`, keyed by the exact Chinese text. Place and country names carry their own `en` and `local`, and need no entry.
- **Keep secrets out:** no confirmation numbers, passport numbers, addresses of homes or door codes. Members keep those in the private files on the page.

Write the files:

```
docs/trips/<slug>/trip.json
docs/trips/<slug>/i18n/en.json
```

## 3. Check it

```bash
python3 scripts/check_trip.py <slug>
```

Fix everything it lists and run it again until it says OK. For real lines on the map (it calls free routing services, so it takes a minute):

```bash
python3 scripts/build_routes.py <slug> --missing-only
```

Then run the check again.

## 4. Preview it

Start the static site (the `frontend` entry in `.claude/launch.json`, or `python3 -m http.server 8001 --directory docs`) and open `http://localhost:8001/?trip=<slug>#all`.
- Look at the overview and a few days, in both 中文 and EN.
- Check the console for errors, and check that pins sit where the places are.
- Show the user a screenshot.

## 5. Upload it (only when the user says so)

Uploading publishes the trip to their server. It needs `trip.env` at the top of the repo (`TRIP_SERVER`, `TRIP_SITE`; see `trip.env.example`). If it's missing, ask the user for those values rather than guessing.

```bash
scripts/plan.sh new <slug> <owner-email>
```

- It prints the trip's link. Tell the user to open it, sign in with that Google account, and invite people from the menu under their name.
- If the server refuses the plan, fix what it lists and run the same command again.
- The itinerary is visible to anyone with the link, while bookings, checklists and entry stay members-only. If the user wants the whole trip hidden from guests:

```bash
scripts/plan.sh visibility <slug> private
```

## Later changes

Members can ask the assistant on the page to change the plan. For a bigger edit by hand, run `scripts/plan.sh pull <slug>`, edit the files, run `check_trip.py`, then `scripts/plan.sh push <slug> "what changed"`.
