---
name: hotel-options
description: Put hotels the group is choosing between on a night of a trip, where only members see them. Use when the user pastes hotel, hostel or Airbnb links for a date, asks to compare places to stay on the site, or wants a hotel option updated or removed.
---

# Add hotel options to a night

The user pastes links and a date. You look each one up and put it on that day's page, under the timeline, as a card only trip members see. The options live on the server in the trip's `private/` folder. Never write them into `trip.json`: that plan is public.

## 1. Look each link up

Open it in the built-in browser with **the whole group** in the search: the pasted link often has 2 adults and 1 room. Change the guests and rooms in the address, and keep the dates to the nights asked for. How many people are going isn't in the plan, so check your memory notes or ask.

Read off the page: the total for everyone with taxes, which rooms and beds that buys, private or shared bathrooms, the last day of free cancellation, the score, whether there's a kitchen, and how few rooms are left. Use the price anyone gets. A signed-in or non-refundable price goes in the note.

Get the drive from that day's last stop from a routing service, not a guess. If the page is blocked or has no rooms for the group, tell the user rather than filling in numbers.

## 2. Write the file

The repo is public, so the hotels go only in this gitignored file, never in a commit.

`docs/trips/<slug>/hotels.json` (gitignored), a list:

```json
[{"id": "casa-example-0508", "nights": ["2027-05-08"],
  "name": "Casa Example", "site": "Booking.com", "score": "8.9/10",
  "url": "https://www.booking.com/hotel/pt/casa-example.html?checkin=2027-05-08&checkout=2027-05-09&group_adults=3&no_rooms=2",
  "photo": "https://…",
  "area": {"zh": "…", "en": "Alfama, 5 min walk from the tram"},
  "rooms": {"zh": "…", "en": "2 rooms, one double bed each"},
  "note": {"zh": "…", "en": "Shared kitchen. Only 1 of each room left."},
  "price": 240, "currency": "EUR", "people": 3,
  "cancelBy": "2027-05-01", "checked": "2027-01-10"}]
```

- `price` is the total for all `people` over all `nights`; the page works out the share each.
- `cancelBy` is the last day it can still be cancelled ("before 2 May" is `05-01`). Use `null` when it can't be.
- `url`: the plain hotel address with the dates and guests. Drop tracking and session parameters (`sid`, `aid`, `label`, …).
- `photo`, `score` and `note` are optional. The other fields are required, and the server refuses unknown ones.

## 3. Upload and check

```bash
scripts/plan.sh add-hotels <slug> docs/trips/<slug>/hotels.json
```

The same `id` replaces an option, and the others on the server stay. `scripts/plan.sh hotels <slug>` lists them, and `scripts/plan.sh remove-hotel <slug> <id>` takes one off. A user who asks for links to be put on the site has asked for the upload. Then tell them how the options compare and which you'd pick.
