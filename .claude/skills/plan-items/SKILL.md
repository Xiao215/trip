---
name: plan-items
description: Add, change or reshape items in an existing trip's plan (stops, meals, walks, free time to wander, moves, optional extras), following the house rules for which kind of item to use. Use when the user wants to add something to a day, rework a day, turn a walk into free time or back, or tidy vague entries in docs/trips/<slug>/trip.json.
---

# Add or change items in a trip plan

A trip is data only: `docs/trips/<slug>/trip.json` and its English in `docs/trips/<slug>/i18n/en.json`. `TRIP_FORMAT.md` has every field. This skill is about **which kind of item to use** and how to write it well. To start a whole new trip, use the `new-trip` skill.

## 1. Get the latest plan

Members edit the plan on the page too, so always start from the server's copy:

```bash
scripts/plan.sh pull <slug>
```

## 2. Pick the kind of item

Ask one question first: **does it matter when you are there?**

| The thing | Use |
|---|---|
| Has a set time: a booking or slot, a tour, a ceremony (changing of the guard), a service, a sunset you want to catch, a last train | a **stop** with `start` and `end` |
| A meal at a particular place (`kind: food`) | a **stop** |
| A visit you pay for, or spend more than ~30 min inside: a museum, a castle, a tower climb with a ticket | a **stop** |
| A hike or trail with its own path, a check-in (`stay`), a rental pick-up | a **stop** |
| Getting from A to B | a **move** (look up real departures with the `transport` skill) |
| Two or more places nearby that you see from outside or pop into briefly (squares, streets, monuments, viewpoints, free churches, gardens, shop streets), in no fixed order | a **free-time block** (`t: "wander"`) |
| One area you roam on its own, with nothing else nearby worth listing | a **stop** (`kind: city`) |
| One stop whose text names several sights to walk past ("along Stengade, then the cathedral and the priory") | **free time**, one pick per sight: the text was already describing a walk |
| Something worth doing that isn't in the plan | an **option** on the day |

**Mark every place you send people to.** On the trip they follow the numbered stops and don't read the paragraphs, so a place that's only named in a `body`, `tips` or `facts` gets missed. If the text says to go there, walk past it, turn back at it, leave through it or eat at it, give it its own entry in `places` with its exact pin, and make it a pick, a stop or an option:
- **A viewpoint, gate, ruin or second waterfall along a walk or hike:** its own pick or stop, in the order you reach it. On a hike, the first stop keeps the trail line and the distance.
- **A meal:** one named restaurant with its own pin, not "find somewhere by the canal" pinned to the town. Backups go in the text.
- **"If you have time" or "nearby there's also":** an option.
- **Can't say where it is or why to go?** Cut it.

Things that **don't** make something a stop:
- A photo spot with detailed directions (where to stand, which way to face). Put the directions on the pick (`facts`, `tips`).
- A long history. Put it in the pick's `body`, or in the place's `story`.
- Opening hours. Give the pick `hours` (and `days`), and the page warns you on the day.

## 3. Shape a walking day

A walking day alternates: **free time → timed stop → free time → meal …**

- Cut the walk at every timed thing. The free time before a timed stop ends when you need to be there. The page says "be at X by …" and, with "near me" on, when to leave.
- A day can have several free-time blocks. Gamla Stan, for example: changing of the guard (stop, 13:15) → Livrustkammaren (stop, ticketed) → free time in the old town (Iron Boy, Storkyrkan, Stortorget, the album-cover corner, the narrowest lane) → dinner (stop, 18:00).
- Make a block only for 45 min or more with two or more places. A shorter gap is just a walk move.
- Timed stops in a row joined by walks can share a `group` (one walking-route row). Never give a free-time block a `group`, and drop `group` from a stop left alone in a group of one.

## 4. Write a free-time block

```json
{"t": "wander", "name": "老城闲逛", "start": "15:00", "end": "17:55", "place": "gamla_stan",
 "body": "…", "tips": ["…"],
 "picks": [{"place": "jarnpojken", "why": "摸摸 15 cm 迷你小铜像许愿"},
           {"place": "storkyrkan", "why": "…", "hours": "09:00-16:00", "body": "…", "facts": [["门票", "…"]]}]}
```

- **`start`/`end`:** from when the stop before ends to when the stop after starts. A walk to the next stop is part of the block, so don't add a walk move between them. Keep moves of other modes (metro, train, drive).
- **`place`:** the area itself (`gamla_stan`). Its photos lead the block.
- **Picks are all equal**, 2–8 of them. Leave out any place that is already a stop that day.
- **List the picks in walking order**, from where you arrive (the stop or move before) to where you leave (the stop or move after). Work out the shortest order rather than guessing. As a check, the loop's walking time (about 70 m a minute, ×1.3 for streets) should be under half the free time.
- **`why`:** one line on what to do there; it's always shown.
- **`body`, `facts`, `tips`** on a pick (*optional*) hold the details: history, directions, prices. They show when you tap the place.
- **`hours`** is `"HH:MM-HH:MM"`, and **`days`** lists the only weekdays it's on, in `Mon`–`Sun`.
- **New places:** add them to `places` with `zh`, `local`, `en` and `ll`. Look the coordinates up (OpenStreetMap Nominatim works, one request a second) and check them against nearby places.

## 5. Check, draw, preview

```bash
python3 scripts/check_trip.py <slug>
python3 scripts/build_routes.py <slug> --missing-only
```

- `build_routes.py` draws walks, drives and the free-time loops along real streets. Run it again (without `--missing-only`) on a block whose picks or order changed. Otherwise the page falls back to straight lines.
- Every new Chinese string needs its English in `en.json`, keyed by the exact Chinese text. Place names don't: they carry `en` and `local`.
- Preview at `http://localhost:<port>/?trip=<slug>#<date>` (`.claude/launch.json`). Open the changed blocks, check the order and the loop on the map, and look at both 中文 and EN.

## 6. Upload, only when the user says so

```bash
scripts/plan.sh pull <slug>    # first, into a scratch copy, to see whether anyone edited since step 1
scripts/plan.sh push <slug> "what changed"
```

If someone edited in the meantime, redo your change on top of their version rather than overwriting it. A plan that uses a field the live server doesn't know yet is refused, so ship the code first (merge to main, then `scripts/pi-update.sh` on the server).
