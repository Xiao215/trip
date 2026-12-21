---
name: transport
description: Find, check and write the transport in a trip plan (flights, trains, ferries, airport and commuter trains, buses), with departures that really run on that date, the right ticket, and enough time to connect. Use when adding or changing a move between towns, when asked to check or verify transport times, when the user asks "is this train right", "what if we miss it" or "is the transfer long enough", before uploading a plan whose times were estimated, and when a route on the map looks wrong.
---

# Find and write transport

A plan's transport is only useful if the departure exists. Estimated times look exactly like real ones on the page, so **look each one up for its own date, and never write a clock time or "every 30 min" you haven't seen in a timetable.**

`TRIP_FORMAT.md` has the fields. For stops, meals and free time, use the `plan-items` skill.

## 1. List what needs checking

Pull first (`scripts/plan.sh pull <slug>`), then list every move with `mode` `flight`, `ferry`, `train` or `bus` that has a clock time. Rank them by what a miss costs:

1. **Anchors:** flights, ferries, long-distance trains, anything booked or running once or twice a day. Always check.
2. **Feeders:** the train or bus that gets you to an anchor. Always check, and work backwards from the anchor's closing time.
3. **City hops** on a metro or tram every few minutes. A duration is enough; don't invent a departure.

## 2. Look it up

Go straight to a live search for the **exact date**, in the built-in browser. Plain page fetches and general web searches mostly fail here: airline sites refuse them, and articles describe other seasons.

| What | Where |
|---|---|
| Flights | `https://www.google.com/travel/flights?q=one%20way%20flights%20from%20TLL%20to%20BGO%20on%202027-07-11&hl=en&curr=CAD` (add `%20nonstop`), then read the page text. Gives times, connection length and today's fare |
| SJ trains, and others in Sweden | `https://www.sj.se/en/search-journey/choose-journey/<from>/<to>/<yyyy-mm-dd>`, with full station names (`Stockholm%20Central`, `Uppsala%20Central`; a name it doesn't know drops you back on the search form) |
| Stockholm commuter trains (SL) | the keyless API at `https://journeyplanner.integration.sl.se/v2/` (`stop-finder`, then `trips` with `itd_date=YYYYMMDD`, `itd_time=HHMM`). Times come back in UTC |
| Tallink Silja | `https://booking.tallink.com/?country=XZ&date=<yyyy-mm-dd>&from=sto&to=hel&locale=en&voyageType=CRUISE` (`SHUTTLE` for Helsinki–Tallinn). Also names the ship |
| Destination Gotland | `https://www.destinationgotland.se/turlista/`, date picker |
| Anything else | the operator's own booking or timetable page first, an aggregator only as a hint |

- **Check that the page shows your date and stations** before you read times off it. These pages open on today, and a name search can put a different place first (the first hit for "Nynäshamn station" was Ösmo).
- **Wait for the list to finish loading.** Look earlier and later than the planned time, so you also get the departure before and the one after.
- **Date not published yet:** use the same weekday in the nearest published week of the same season, check that two or three dates agree, and say in the note which date the times are from and when to recheck. A winter timetable says little about July.
- **Couldn't check it:** say so to the user. Don't let it pass as checked.
- Decline optional cookies. Search only; never book, sign in or enter personal details.

## 3. Check that it works on the day

- **Work back from when the door closes, not from departure.** Ferries stop taking foot passengers well before sailing, airlines close bag drop. Take the cutoff from the operator; if you only have a secondhand figure, say so.
- **Count the whole chain:** arrival + the walk + the queue, against the cutoff. "Direct to the port" still leaves a walk.
- **Know the miss.** For each anchor, find the next departure and what a miss costs (a later boat, or a night lost and a ticket that can't be changed). For each feeder, find the one before.
- **Offer choices by cost.** An earlier train is safer but means getting up earlier. Give your pick, and let the user choose the margin.
- **Don't overstate the danger either.** Find the real rule before calling something tight. A 55-minute connection on one ticket, within Schengen, bags checked through, is fine when the airline's minimum is 35. Two separate tickets, a border check, a change of terminal or collecting bags is what makes a connection risky.
- **Tickets cross borders badly.** Check that one ticket covers the whole ride. A regional pass may stop at the county line (Stockholm–Uppsala needs a combined SL+UL ticket), and the next train may belong to another operator, so a backup can need its own ticket.
- **Fill or absorb the difference.** If a real departure is later or earlier than planned, move the stops around it on both sides, and recheck opening hours and last entry.

When the user doubts a time, look it up again rather than defending it. If it was an estimate, say so.

## 4. Write it

The `note` on the move, in this order: where to board and which line, the times, the ticket and price, the one before or after if you miss it, and what to recheck and when.

> 从 Stockholm City（中央车站地下的通勤火车站）坐 SL 40 路直达乌普萨拉，13:08 → 14:04。要买 SL+UL 联程票，成人 81 SEK，150 分钟有效。没赶上就坐 13:31 的 SJ 火车，14:09 到，票要另买

- Set `start`/`end` in each place's local time, `mins` as the real elapsed time (time zones!), `alight`, and `app` for the app that sells the ticket.
- Leave out a flight number, ship or train number you didn't see for that date. Schedules get retimed and ships swap.
- Date the price: fares move, and the plan, the booking and the note must agree.
- No hype ("优雅抵达", "神仙联程") and no "about 15:00" for a train that leaves at 15:26.

**The same time is written in many places.** Find them all, before the change and again after:

```bash
python3 .claude/skills/transport/scripts/find_text.py <slug> '15:00|20:15' --day 2027-07-03
```

Usually: the move and the stops on either side, the day's `sub` and `title`, the leg's `items`, the booking (`for`, `summary`, `key`, `cost`, `links`), the next hotel's booking, and place guides that say "you arrive at 13:48". Each changed Chinese string needs a new English entry under the new text; drop the old entry if nothing uses it.

## 5. Draw the line on the map

`python3 scripts/build_routes.py <slug> --day=<yyyy-mm-dd>` draws a day's moves (it keeps ferry lines that exist: delete the `geom` to redraw one). A wrong line still passes `check_trip.py`, so check it yourself:

- **The line must match the note.** The router takes the road nearest the pin, which can be the wrong bank of a river (Dettifoss: east on 864 when the plan says 862 to the west car park) or a gravel shortcut. This compares every drive's roads, time and end point with its note:

  ```bash
  python3 .claude/skills/transport/scripts/check_roads.py <slug> --day 2027-07-28
  ```

  Its flags are hints. "Note says 862, route doesn't use it" is usually a real mistake; "not in the note" often isn't.
- **Force the way with `trail`** on the move (`TRIP_FORMAT.md`): for a drive, the start, a point on the road to take, and the car park. For a ferry, its quays.
- **Give trains, metros and trams their stations in `trail`:** board, any change, get off, the same ones the note names. Searching from a hotel to a sight gives buses and wrong lines.
- **Pin places where you arrive:** an airport's terminal, not its runway; a scenic road on the road itself.
- **A drive ends at the car park.** The walk from there belongs to the stop, so a line that stops short of a waterfall is right. Don't stretch the drive along a footpath.
- **Look at each changed line on the map**, zoomed in: boats on water, trains on tracks, the end at the right car park.
- **A new route can change the time.** If the router's time is well over the plan's, move the stops or tell the user.

## 6. Check and hand over

Run `python3 scripts/check_trip.py <slug>` (it checks the format, not whether a train exists). Then tell the user, in this order: what was wrong and what it changes in the day, what matched, and what you couldn't check. Give the source pages.

Upload only when the user says so, as in `plan-items` step 6: pull again right before pushing, and if someone edited meanwhile, redo your change on theirs.
