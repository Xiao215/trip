---
name: trip-overviews
description: Write or rewrite a trip's summary text, the trip's opening paragraph (`lede`) and each leg's paragraph (`legs[].body`) and day lines (`legs[].items`), so they say at a high level what the trip or stretch is like and what to expect, not every booking detail. Use when writing a new trip's overview, when a summary has grown into a list of restaurants, times and flight numbers, or when the user says an overview is too detailed or reads badly.
---

# Write a trip's overview text

The overview is what someone sees first: the trip's opening paragraph, then one card per leg (country or stretch). It answers "what is this trip, and what am I in for?" The detail lives one level down, on each day's timeline, so the overview can leave it out.

All of this text is in `docs/trips/<slug>/trip.json`, with its English in `i18n/en.json` keyed by the exact Chinese text. Start with `scripts/plan.sh pull <slug>`.

## The three levels

| Field | Shown | Says |
|---|---|---|
| `lede` | top of the trip page, the first text anyone reads | the whole trip in 2–3 sentences: how long, where, and its shape (e.g. "cities by train first, then two road trips") plus the highlights that make it this trip |
| `legs[].body` | each leg's card on the overview | that stretch in 2–4 sentences: the base and nights, how you get around, the 2–4 headline sights or events, the pace, and how you arrive and leave |
| `legs[].items` | the bullets under a leg's photos | one line per day: date, from → to, and the day's 2–4 headline places |

## What goes in

- **The character of the stretch:** a walking city, a road trip, a rest stop between long drives, a half-day stopover.
- **What to expect:** the pace (relaxed, full), the effort (long drives every day, a new bed every night, lots of walking), and anything that shapes the whole stretch (an overnight flight that lands early, a festival you're there for).
- **Headline places and events**, the ones someone would recognise or look forward to: Medieval Days, the fjord cruise, Geiranger. Two to four per paragraph, not the whole list.
- **How you arrive and leave**, as a mode and a rough time of day: "an afternoon flight via Helsinki", "an overnight cruise".

## What stays out

- **Restaurants and cafés by name**, in the lede, bodies and day lines alike. Name one only if it is itself a reason to go (a famous place that's hard to book, a one-off like lunch inside a friend's office). An ordinary dinner booking is not.
- **Clock times, flight numbers, airlines, connection lengths:** "15:35 Finnair, 1h20m transfer" belongs on the day. Keep a time only if it changes what the reader expects (the only day trip with a 05:00 start).
- **Planning wins the reader doesn't care about:** "no one-way drop fee", "no early alarm", "zero backtracking". They were reasons to choose the plan, not things to look forward to. Say the effect instead if it matters ("afternoon flights in and out, so no early starts" in a rest stretch is fine).
- **Hype:** 优雅, 高效, 满血, 打卡, 精华, "smoothly", "must-see". Say what happens.
- **Every stop of every day.** If the body reads like the day lines joined with semicolons, it's too long.
- **Prices and booking status:** those are in Prep.

## Style

- Plain sentences, not one long sentence chained with semicolons and colons. About 60–130 Chinese characters for a leg body, a little more for the lede.
- Use `[[place]]` links for the places you do name. Don't link a place that isn't in `places`.
- A link shows the place's full name (`zh` or `en`), so don't add a word the name already has: `[[snaefellsnes]]` is 斯奈山半岛, so `[[snaefellsnes]]半岛` shows 斯奈山半岛半岛. Look up the names before writing around them.
- Chinese first, then the English in `en.json` as a natural translation (not word for word). When the Chinese text changes, its old key in `en.json` goes and the new one comes in.
- English day lines use "Jul 10", not "7/10".

## Example

Too much (a Tallinn leg):

> 7/9 傍晚抵塔林连住 2 晚：周五晚先吃 Rataskaevu 16 与夜游老城；周六完整逛足中世纪节最热闹的主场市集、下城城墙、托姆比亚上城观景台与诺布莱斯纳潜艇船厂区吃 Lore Bistroo；周日上午登圣奥拉夫教堂并逛巴洛克夏宫卡德里奥宫与公园后，下午乘 15:35 芬兰航空联程（赫尔辛基申根区行李直挂转机 1h20m）傍晚 19:10 优雅抵卑尔根。

Right level:

> [[tallinn]]住 2 晚，正好碰上中世纪节。一整天泡在城墙围起的老城：节日市集、城墙和[[toompea]]上城观景台都在步行范围，傍晚去海边旧船厂区[[noblessner]]。最后半天看[[st_olaf_church]]和[[kadriorg]]宫，下午经赫尔辛基转机飞[[bergen]]，行李直挂。

Day line: `7/10 [[tallinn]]：中世纪节市集、下城城墙、[[toompea]]观景台、[[noblessner]]船厂区`, not `…[[noblessner]]与 Lore Bistroo`.

## Check and upload

```bash
python3 scripts/check_trip.py <slug>
python3 scripts/i18n_strings.py <slug>   # should say 0 to do
```

Preview the overview in both 中文 and EN (see the `new-trip` skill). Upload with `scripts/plan.sh push <slug> "Rewrite overview text"` only once the user says so.
