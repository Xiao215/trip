#!/usr/bin/env python3
"""Compare every drive in a trip with what its note says: the roads, the time, and whether the line reaches the pin.

    python3 .claude/skills/transport/scripts/check_roads.py <slug> [--day 2027-07-28] [--all]

Lists the drives worth a look (--all lists every one). It's a hint, not a verdict: a note may name a road only as an
alternative, and roads get renumbered.
"""
import argparse
import pathlib
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[4] / "scripts"))
from build_routes import dist, get, seg_dist  # noqa: E402
from tripdata import decode, load, trip_files  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("slug")
ap.add_argument("--day")
ap.add_argument("--all", action="store_true")
a = ap.parse_args()

trip = load(trip_files(a.slug)[0])
ll = lambda x: tuple(trip["places"][x]["ll"]) if isinstance(x, str) else tuple(x)
num = lambda r: re.sub(r"^F(?=\d)", "", re.sub(r"\s", "", r.upper()))  # "E 16" and "E16", F208 and 208 are one road


def note_roads(note):
    """Road numbers in a note: E16, F208, "862 号", "32 → 26 → 208 号", "route 1"."""
    found = re.findall(r"\b[EF] ?\d{1,4}\b", note, re.A)
    for run in re.findall(r"((?:[EF]?\d{1,4}\s*(?:→|/|、|接|转)\s*)*[EF]?\d{1,4})\s*号(?!线|航站楼|码头|站台)", note):
        found += re.findall(r"[EF]?\d{1,4}", run)
    found += re.findall(r"\b(?:route|road|rv|fv|highway|hwy)\.? ?(\d{1,4})\b", note, re.I)
    return {num(r) for r in found}


def planned_mins(s):
    if s.get("mins"):
        return s["mins"]
    if s.get("start") and s.get("end"):
        t = [int(x[:2]) * 60 + int(x[3:5]) for x in (s["start"], s["end"])]
        return (t[1] - t[0]) % 1440
    return None


def check(job):
    day, s = job
    head = f"{day} {' → '.join(str(p) for p in s['path'])}"
    pts = ";".join(f"{lon},{lat}" for lat, lon in map(ll, s.get("trail") or s["path"]))
    url = f"https://router.project-osrm.org/route/v1/driving/{pts}?overview=full&geometries=polyline&steps=true"
    for attempt in range(3):
        try:
            r = get(url, timeout=30)["routes"][0]
            break
        except Exception as e:
            err = e
            time.sleep(1 + attempt)
    else:
        return head, [f"not checked: {err}"], ""
    roads = {}
    for leg in r["legs"]:
        for st in leg["steps"]:
            for ref in (st.get("ref") or "").split(";"):
                if ref.strip():
                    roads[num(ref)] = roads.get(num(ref), 0) + st["distance"] / 1000
    said, why = note_roads(s.get("note") or ""), []
    if said - set(roads):
        why.append(f"note says {', '.join(sorted(said - set(roads)))}, route doesn't use it")
    extra = [f"{k} ({v:.0f} km)" for k, v in roads.items() if said and v >= 5 and k not in said]
    if extra:
        why.append(f"route uses {', '.join(extra)}, not in the note")
    plan, mins = planned_mins(s), r["duration"] / 60
    if plan and mins > plan + max(10, plan * 0.15):
        why.append(f"router says {mins:.0f} min, plan has {plan}")
    line = decode(s["geom"]) if s.get("geom") else []
    if len(line) < 2:
        why.append("no line: run build_routes.py")
    else:
        gap = dist(line[-1], ll(s["path"][-1]))
        if gap > 0.3:
            why.append(f"line stops {gap * 1000:.0f} m short of {s['path'][-1]}: fine only if you walk the rest")
        route = decode(r["geometry"])
        off = max(min(seg_dist(p, u, v) for u, v in zip(line, line[1:])) for p in route[::max(1, len(route) // 60)])
        if off > 0.3:
            why.append(f"the stored line is up to {off:.1f} km from this route: rebuild it")
    return head, why, ", ".join(f"{k} {v:.0f}" for k, v in roads.items() if v >= 1)


jobs = [(d["date"], s) for d in trip["days"] if not a.day or d["date"] == a.day
        for s in d["segs"] if s.get("t") == "move" and s.get("mode") == "drive"]
flagged = 0
with ThreadPoolExecutor(3) as ex:
    for head, why, roads in ex.map(check, jobs):
        flagged += bool(why)
        if why or a.all:
            print(f"{head}\n   roads (km): {roads}")
            for w in why:
                print(f"   ? {w}")
print(f"{len(jobs)} drive(s), {flagged} to look at")
