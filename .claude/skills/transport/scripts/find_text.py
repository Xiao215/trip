#!/usr/bin/env python3
"""List every text in a trip that matches a pattern, with its English.

    python3 .claude/skills/transport/scripts/find_text.py <slug> '15:00|20:15|Symphony' [--day 2027-07-03]

Use it before a change to find all the copies of an old time, ship or price,
and after it to see that none is left. --day keeps that day, plus everything
outside `days` (bookings, legs, place guides).
"""
import argparse, json, pathlib, re

ap = argparse.ArgumentParser()
ap.add_argument("slug")
ap.add_argument("pattern")
ap.add_argument("--day")
a = ap.parse_args()

root = pathlib.Path("docs/trips") / a.slug
trip = json.loads((root / "trip.json").read_text())
en_file = root / "i18n/en.json"
en = json.loads(en_file.read_text()) if en_file.exists() else {}
pat = re.compile(a.pattern)
hits = 0


def around(text):
    m = pat.search(text)
    if not m:
        return text[:120]
    return text[max(0, m.start() - 60):m.end() + 60].replace("\n", " ")


def walk(node, path):
    global hits
    if isinstance(node, dict):
        for k, v in node.items():
            if k != "geom":
                walk(v, f"{path}.{k}")
    elif isinstance(node, list):
        for i, v in enumerate(node):
            if path == ".days" and a.day and v.get("date") != a.day:
                continue
            walk(v, f"{path}[{v['date'] if path == '.days' else i}]")
    elif isinstance(node, str):
        tr = en.get(node, "")
        if pat.search(node) or pat.search(tr):
            hits += 1
            print(f"{path}\n   {around(node)}")
            if tr:
                print(f"   EN {around(tr)}")


walk(trip, "")
print(f"{hits} match(es)")
