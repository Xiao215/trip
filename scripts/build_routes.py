"""Fill in real map geometry for a trip pulled to this laptop (docs/trips/<slug>/trip.json).

- drive: OSRM driving (OpenStreetMap roads, F-roads included), then the mapped gravel track to the pin if it stops short
- bus:   OSRM driving (real road & tunnel routes)
         Both follow a move's "trail" instead of its path when it has one: the points to go through, start to finish.
         Use it when the router takes another road than the note says, or stops on the wrong side of a river
- walk:  OSM Germany OSRM foot router (real streets, bridges, park paths)
- bike:  OSM Germany OSRM bike router
- train, metro, tram: Transitous (MOTIS) pan-European timetable router, else OpenStreetMap's tracks (BRouter); never a
         road. Between two sights it often picks a bus or the wrong line, so list the ride's stations in "trail"
- ferry: OSRM foot, which crosses the water on OpenStreetMap's mapped ferry lanes, passenger boats included; only for
         a ferry with no geom yet, and only if the result is mostly on the water ("trail" gives its quays, if the
         path starts or ends away from them)

- wander: the free-time loop (start, the picks in order, finish, as wanderRoute in docs/app.js works it out),
         one multi-stop request to the same OSRM foot router as walks

Results are stored as Google encoded polylines (precision 5) in "geom", plus "km" for drives.

Usage (then scripts/plan.sh push <slug> "map routes"):
  python3 scripts/build_routes.py <slug>                 # rebuild all non-flight moves (ferries: only missing ones) and free-time loops
  python3 scripts/build_routes.py <slug> --missing-only  # only fill those currently missing geom
  python3 scripts/build_routes.py <slug> --day=2027-07-28  # only that day
"""

import json
import math
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta

from build_trails import load_osm_graph, nearest_node, shortest_path
from tripdata import decode, dist_km as dist, encode, load, save, slug_arg, trip_files

UA = {"User-Agent": "trip-planner/1.0 (personal trip page)", "Accept": "application/json"}


def get(url, data=None, timeout=45):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def thin(pts, tol_km=0.008):
    """Drop points that sit within tol_km of the line without them (Douglas–Peucker). Unlike keeping one point every so
    many metres, this keeps every hairpin and bend, and spends nothing on straights."""
    if len(pts) <= 2:
        return pts
    keep = {0, len(pts) - 1}
    todo = [(0, len(pts) - 1)]
    while todo:
        i, j = todo.pop()
        far, at = tol_km, None
        for m in range(i + 1, j):
            d = seg_dist(pts[m], pts[i], pts[j])
            if d > far:
                far, at = d, m
        if at is not None:
            keep.add(at)
            todo += [(i, at), (at, j)]
    return [pts[m] for m in sorted(keep)]


def path_km(pts):
    return sum(dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def osrm_route(points, profile="driving"):
    coords = ";".join(f"{lon},{lat}" for lat, lon in points)
    if profile == "foot":
        url = f"https://routing.openstreetmap.de/routed-foot/route/v1/foot/{coords}?overview=full&geometries=polyline"
    elif profile == "bike":
        url = f"https://routing.openstreetmap.de/routed-bike/route/v1/bike/{coords}?overview=full&geometries=polyline"
    else:
        url = f"https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=polyline"
    r = get(url)
    route = r["routes"][0]
    pts = decode(route["geometry"], precision=5)
    km = route["distance"] / 1000
    mins = route["duration"] / 60
    return thin(pts, 0.004 if profile in ("foot", "bike") else 0.008), km, mins


RAIL_MODES = {"SUBWAY", "TRAM", "RAIL", "REGIONAL_RAIL", "HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL", "METRO", "SUBURBAN",
              "REGIONAL_FAST_RAIL", "FUNICULAR"}


def transit_route(points, rides_only=False):
    """Query Transitous (MOTIS) for real rail/metro/tram track geometry. None if every way there needs a bus or a ferry.
    rides_only leaves out the walks at both ends."""
    (lat1, lon1), (lat2, lon2) = points[0], points[-1]
    url = (
        f"https://api.transitous.org/api/v1/plan?"
        f"fromPlace={lat1},{lon1}&toPlace={lat2},{lon2}&time={transit_time()}&numItineraries=5"
        f"&transitModes=TRAM,SUBWAY,RAIL,REGIONAL_RAIL,REGIONAL_FAST_RAIL,HIGHSPEED_RAIL,LONG_DISTANCE,FUNICULAR"
    )
    try:
        its = get(url, timeout=30).get("itineraries") or []
    except Exception:
        return None
    rides = lambda it: [l for l in it.get("legs", []) if l.get("mode") != "WALK"]
    its = [it for it in its if rides(it) and all(l.get("mode") in RAIL_MODES for l in rides(it))]
    if not its:
        return None
    best = min(its, key=lambda it: (len(rides(it)), it.get("duration", 999999)))
    legs = best["legs"]
    if rides_only:
        idx = [i for i, l in enumerate(legs) if l.get("mode") != "WALK"]
        legs = legs[idx[0]:idx[-1] + 1]
    pts, tags = [], []
    for leg in legs:
        lg = leg.get("legGeometry") or {}
        if lg.get("points"):
            pts += decode(lg["points"], precision=lg.get("precision", 7))
        if leg.get("mode") != "WALK":
            tags.append(":".join(x for x in (leg.get("mode"), leg.get("routeShortName")) if x))
    if len(pts) < 2:
        return None
    return thin(pts), path_km(pts), best.get("duration", 0) / 60, ",".join(tags)


def track_route(points):
    """The way along OpenStreetMap's railway tracks (BRouter's rail profile), for lines Transitous has no timetable for."""
    lonlats = "|".join(f"{lon},{lat}" for lat, lon in points)
    url = f"https://brouter.de/brouter?lonlats={lonlats}&profile=rail&alternativeidx=0&format=geojson"
    for attempt in range(3):
        try:
            f = get(url)["features"][0]
            break
        except Exception:  # busy: it kills searches rather than queueing them
            time.sleep(2 + 2 * attempt)
    else:
        return None
    pts = [(c[1], c[0]) for c in f["geometry"]["coordinates"]]
    km = path_km(pts)
    if km > RAIL_DETOUR * path_km(points):
        return None
    return thin(pts), km, 0, "tracks"


RAIL_DETOUR = 1.8  # a track "route" longer than this times the straight line isn't the line people ride


def rail_route(points, stations):
    """A train, metro or tram ride. With the move's stations ("trail": where to board, any station to pass or change at,
    where to get off), it walks to the first, follows the line through them and walks on from the last; without them,
    Transitous picks the stations. None if no line is found: a road is never drawn for a train."""
    if not stations:
        return transit_route(points) or track_route(points)
    pts, tags = [], []
    for a, b in zip(stations, stations[1:]):
        r = transit_route([a, b], rides_only=True)
        if r and (r[1] > RAIL_DETOUR * dist(a, b) or dist(r[0][0], a) > 0.4 or dist(r[0][-1], b) > 0.4):
            r = None  # went round, or boarded somewhere else
        r = r or track_route([a, b])
        if not r:
            return None
        pts += r[0]
        tags.append(r[3])
    for end, first in ((points[0], True), (points[-1], False)):
        if dist(end, pts[0 if first else -1]) > 0.06:
            way = osrm_route([end, pts[0]] if first else [pts[-1], end], "foot")[0]
            pts = way + pts if first else pts + way
    return pts, path_km(pts), 0, ",".join(tags)


def transit_time() -> str:
    """Transitous only knows timetables near today, and a line's track is the same any day: ask about next Tuesday
    at 10:00 UTC rather than the trip's own date."""
    d = date.today() + timedelta(days=(1 - date.today().weekday()) % 7 or 7)
    return f"{d.isoformat()}T10:00:00Z"


# ---------- free time to wander: the same stops as wanderFrom / wanderTo / wanderRoute in docs/app.js ----------

LOOP_FIT_KM = 0.15  # drawLoop in docs/app.js only uses a geom whose picks are this close to it
LOOP_END_KM = 0.3  # and whose ends are this close (a start on a quay or in a park can be far from the street)


def _seg_place(sg, end, places):
    """The place a stop is at, or where a move or another free-time block ends (end=-1) or starts (end=0), if it's a
    place id with a position."""
    if sg.get("t") == "stop":
        pid = sg.get("place")
    elif sg.get("t") == "move" and sg.get("path"):
        pid = sg["path"][end]
    elif sg.get("t") == "wander":
        ps = [p.get("place") for p in sg.get("picks") or [] if isinstance(p, dict) and (places.get(p.get("place")) or {}).get("ll")]
        pid = ps[end] if ps else None
    else:
        pid = None
    return pid if isinstance(pid, str) and (places.get(pid) or {}).get("ll") else None


def wander_from(trip, k, i):
    """Where the loop starts: the stop before, or where the move before ends; first thing in the day, last night's bed."""
    segs = trip["days"][k]["segs"]
    pv = segs[i - 1] if i > 0 else None
    if pv is None:
        prev = trip["days"][k - 1]["segs"] if k > 0 else []
        stays = [x for x in prev if x.get("t") == "stop" and x.get("kind") == "stay"]
        if not stays:
            return None
        pv = stays[-1]
    return _seg_place(pv, -1, trip["places"])


def wander_to(trip, k, i):
    """Where it ends: the stop after, or where the move after starts."""
    segs = trip["days"][k]["segs"]
    return _seg_place(segs[i + 1], 0, trip["places"]) if i + 1 < len(segs) else None


def wander_stops(trip, k, i):
    """Start, the picks in the plan's order, finish; no separate start or finish when the first or last pick is it."""
    places, s = trip["places"], trip["days"][k]["segs"][i]
    stops = [p["place"] for p in s.get("picks") or [] if isinstance(p, dict) and isinstance(p.get("place"), str)
             and (places.get(p["place"]) or {}).get("ll")]
    frm, to = wander_from(trip, k, i), wander_to(trip, k, i)
    if frm and not (stops and stops[0] == frm):
        stops.insert(0, frm)
    if to and not (stops and stops[-1] == to):
        stops.append(to)
    return stops


def seg_dist(p, a, b):
    """km from p to the segment a-b (flat, fine at street scale)."""
    k = math.cos(math.radians(p[0]))
    ax, ay = (a[1] - p[1]) * 111.32 * k, (a[0] - p[0]) * 111.2
    bx, by = (b[1] - p[1]) * 111.32 * k, (b[0] - p[0]) * 111.2
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / l2)) if l2 else 0.0
    return math.hypot(ax + t * dx, ay + t * dy)


def loop_misfits(pts, stop_lls, pick_lls):
    """What would make drawLoop fall back to straight lines: ends or picks further than LOOP_FIT_KM from the line."""
    out = []
    if dist(pts[0], stop_lls[0]) > LOOP_END_KM:
        out.append(f"start {dist(pts[0], stop_lls[0]) * 1000:.0f} m off")
    if dist(pts[-1], stop_lls[-1]) > LOOP_END_KM:
        out.append(f"finish {dist(pts[-1], stop_lls[-1]) * 1000:.0f} m off")
    for q in pick_lls:
        d = min(seg_dist(q, pts[j - 1], pts[j]) for j in range(1, len(pts)))
        if d > LOOP_FIT_KM:
            out.append(f"pick {q} {d * 1000:.0f} m off")
    return out


def build_wander(trip, k, i, ll):
    s, date = trip["days"][k]["segs"][i], trip["days"][k]["date"]
    stops = wander_stops(trip, k, i)
    if len(stops) < 2:
        print(f"{date} [wander] {s.get('name', '')}: fewer than two stops, nothing to route")
        return False
    lls = [ll(p) for p in stops]
    req = [q for j, q in enumerate(lls) if j == 0 or q != lls[j - 1]]  # a place twice in a row is no leg
    straight = path_km(lls)
    if len(req) < 2:
        return False
    try:
        pts, km, mins = osrm_route(req, "foot")
    except Exception as e:
        print(f"WARN {date} wander {stops}: {e}")
        return False
    s["geom"] = encode(pts)
    picks = {p["place"] for p in s.get("picks") or [] if isinstance(p, dict)}
    bad = loop_misfits(pts, lls, [ll(p) for p in stops if p in picks])
    print(f"{date} [wander] {stops[0]:>18} → {stops[-1]:<18} {km:6.1f} km  {len(pts):4d} pts  "
          f"{len(stops)} stops, straight {straight:.1f} km (×{km / straight if straight else 0:.2f})")
    if bad:
        print(f"WARN {date} wander: the page will draw straight lines instead ({'; '.join(bad)})")
    return True


def gravel_spur(end, pin):
    """The mapped gravel track or side road from where a drive's line ends to its pin: the router leaves some out. []
    when it already gets there, or when no road a car may use goes on to the pin (a waterfall you walk to)."""
    gap = dist(end, pin)
    if not 0.3 < gap < 4:
        return []
    pad = 0.01
    lats, lons = (end[0], pin[0]), (end[1], pin[1])
    nodes, adj = load_osm_graph((min(lons) - 2 * pad, min(lats) - pad, max(lons) + 2 * pad, max(lats) + pad), drive=True)
    if not adj:
        return []
    a = nearest_node(end, nodes, adj)
    reach, todo = {a}, [a]
    while todo:
        new = {n for n, _ in adj[todo.pop()]} - reach
        reach |= new
        todo += new
    b = min(reach, key=lambda n: dist(nodes[n], pin))  # the closest a car gets, e.g. the car park
    if dist(nodes[a], end) > 0.1 or dist(nodes[b], pin) > 0.6 * gap:
        return []
    way = shortest_path(a, b, nodes, adj)
    return thin(way) if path_km(way) < 3 * gap else []


def drive_route(points, first, last):
    """The drive through points, carried on along gravel to the first and last pins where the router stops short."""
    pts, km, mins = osrm_route(points, "driving")
    head, tail = gravel_spur(pts[0], first)[::-1], gravel_spur(pts[-1], last)
    return head + pts + tail, km + path_km(head) + path_km(tail), mins


def ferry_route(points):
    """Along the mapped ferry lanes (the foot router has the passenger-only boats too). None if most of it is on land:
    there is no mapped lane, and it went round by road. A long way over water is fine, fjords bend."""
    coords = ";".join(f"{lon},{lat}" for lat, lon in points)
    r = get(f"https://routing.openstreetmap.de/routed-foot/route/v1/foot/{coords}?overview=full&geometries=polyline&steps=true")
    route = r["routes"][0]
    afloat = sum(st["distance"] for leg in route["legs"] for st in leg["steps"] if st.get("mode") == "ferry")
    if afloat < route["distance"] / 2:
        return None
    return thin(decode(route["geometry"], precision=5)), route["distance"] / 1000, route["duration"] / 60


def main():
    missing_only = "--missing-only" in sys.argv[1:]
    trip_path, _ = trip_files(slug_arg("usage: python3 scripts/build_routes.py <slug> [--missing-only] [--day=YYYY-MM-DD]"))
    only = next((a[6:] for a in sys.argv[1:] if a.startswith("--day=")), None)
    trip = load(trip_path)
    places = trip["places"]
    ll = lambda x: tuple(places[x]["ll"]) if isinstance(x, str) else tuple(x)

    updated = 0
    for k, day in enumerate(trip["days"]):
        if only and day["date"] != only:
            continue
        for i, s in enumerate(day["segs"]):
            if s.get("t") == "wander":
                if missing_only and s.get("geom"):
                    continue
                if build_wander(trip, k, i, ll):
                    updated += 1
                    time.sleep(0.35)
                continue
            if s.get("t") != "move":
                continue
            mode = s.get("mode")
            if mode not in ("drive", "bus", "walk", "bike", "train", "metro", "tram", "ferry"):
                continue
            if (missing_only or mode == "ferry") and s.get("geom"):
                continue

            pts_in = [ll(p) for p in s["path"]]
            src = mode
            try:
                if s.get("trail") and mode in ("drive", "bus", "walk", "bike"):
                    pts_in = [ll(p) for p in s["trail"]]
                if mode == "drive":
                    pts, km, mins = drive_route(pts_in, ll(s["path"][0]), ll(s["path"][-1]))
                    s["km"] = round(km)
                elif mode == "bus":
                    pts, km, mins = osrm_route(pts_in, "driving")
                elif mode in ("walk", "bike"):
                    try:
                        pts, km, mins = osrm_route(pts_in, "foot" if mode == "walk" else "bike")
                    except Exception:
                        pts, km, mins = osrm_route(pts_in, "driving")
                        src = f"{mode}->drive"
                elif mode == "ferry":
                    res = ferry_route([ll(p) for p in s.get("trail") or []] or pts_in)
                    if not res:
                        print(f"WARN {day['date']} ferry {s['path']}: no mapped ferry lane; left as a straight line")
                        continue
                    pts, km, mins = res
                    src = "osm ferry lane"
                elif mode in ("train", "metro", "tram"):
                    res = rail_route(pts_in, [ll(p) for p in s.get("trail") or []])
                    if not res:
                        print(f"WARN {day['date']} {mode} {s['path']}: no line found; left as it was "
                              f"(add its stations as \"trail\")")
                        continue
                    pts, km, mins, tags = res
                    src = f"transit({tags})"
            except Exception as e:
                print(f"WARN {day['date']} {mode} {s['path']}: {e}")
                continue

            s["geom"] = encode(pts)
            updated += 1
            print(f"{day['date']} [{mode:5}] {s['path'][0]:>18} → {s['path'][-1]:<18} {km:6.1f} km  {len(pts):4d} pts  {src}")
            time.sleep(0.35)

    save(trip_path, trip)
    print(f"\nUpdated {updated} move and free-time loop geometries -> {trip_path}")


if __name__ == "__main__":
    main()
