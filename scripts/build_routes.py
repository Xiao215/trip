"""Fill in real map geometry for a trip pulled to this laptop (docs/trips/<slug>/trip.json).

- drive: OSRM driving (OpenStreetMap roads, F-roads included)
- bus:   OSRM driving (real road & tunnel routes)
- walk:  OSM Germany OSRM foot router (real streets, bridges, park paths)
- bike:  OSM Germany OSRM bike router
- train: Transitous (MOTIS) pan-European GTFS/OSM rail, metro & tram router
         (falls back to OSRM driving if no transit itinerary is returned)
- ferry: OSRM driving, which crosses the water on OpenStreetMap's mapped ferry lanes; only for a ferry with no
         geom yet (a hand-traced one is kept), and only if the result isn't a long way round by land

- wander: the free-time loop (start, the picks in order, finish, as wanderRoute in docs/app.js works it out),
         one multi-stop request to the same OSRM foot router as walks

Results are stored as Google encoded polylines (precision 5) in "geom", plus "km" for drives.

Usage (then scripts/plan.sh push <slug> "map routes"):
  python3 scripts/build_routes.py <slug>                 # rebuild all non-flight moves (ferries: only missing ones) and free-time loops
  python3 scripts/build_routes.py <slug> --missing-only  # only fill those currently missing geom
"""

import json
import math
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta

from tripdata import decode, dist_km as dist, encode, load, save, slug_arg, trip_files

UA = {"User-Agent": "trip-planner/1.0 (personal trip page)", "Accept": "application/json"}


def get(url, data=None, timeout=45):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def thin(pts, min_km):
    if len(pts) <= 2:
        return pts
    keep = [pts[0]]
    for p in pts[1:-1]:
        if dist(keep[-1], p) >= min_km:
            keep.append(p)
    if dist(keep[-1], pts[-1]) > 0.001 or len(keep) == 1:
        keep.append(pts[-1])
    return keep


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
    min_km = 0.025 if profile in ("foot", "bike") else (0.3 if km > 40 else 0.08)
    return thin(pts, min_km), km, mins


def transit_route(points):
    """Query Transitous (MOTIS) for real rail/metro/tram/bus track geometry."""
    (lat1, lon1), (lat2, lon2) = points[0], points[-1]
    rail_modes = {"SUBWAY", "TRAM", "RAIL", "REGIONAL_RAIL", "HIGHSPEED_RAIL", "LONG_DISTANCE", "METRO", "REGIONAL_FAST_RAIL"}

    for extra in (
        "&transitModes=TRAM,SUBWAY,RAIL,REGIONAL_RAIL,REGIONAL_FAST_RAIL,HIGHSPEED_RAIL,LONG_DISTANCE",
        "",
    ):
        url = (
            f"https://api.transitous.org/api/v1/plan?"
            f"fromPlace={lat1},{lon1}&toPlace={lat2},{lon2}"
            f"&time={transit_time()}&numItineraries=3{extra}"
        )
        try:
            j = get(url, timeout=30)
        except Exception:
            continue
        its = j.get("itineraries") or []
        if not its:
            continue
        # Prefer an itinerary that actually uses rail/metro/tram (not pure walking)
        def score(it):
            modes = {l.get("mode", "") for l in it.get("legs", [])}
            has_rail = bool(modes & rail_modes)
            has_transit = any(m != "WALK" for m in modes)
            return (0 if has_rail else (1 if has_transit else 2), it.get("duration", 999999))

        best = min(its, key=score)
        modes = {l.get("mode", "") for l in best.get("legs", [])}
        if not any(m != "WALK" for m in modes):
            continue

        pts = []
        leg_tags = []
        for leg in best["legs"]:
            lg = leg.get("legGeometry") or {}
            enc = lg.get("points")
            if not enc:
                continue
            prec = lg.get("precision", 7)
            leg_pts = decode(enc, precision=prec)
            if pts and leg_pts and dist(pts[-1], leg_pts[0]) < 0.01:
                leg_pts = leg_pts[1:]
            pts.extend(leg_pts)
            m = leg.get("mode", "")
            sn = leg.get("routeShortName", "")
            if m != "WALK":
                leg_tags.append(f"{m}:{sn}" if sn else m)
        if len(pts) >= 2:
            km = path_km(pts)
            min_km = 0.35 if km > 50 else 0.04
            return thin(pts, min_km), km, best.get("duration", 0) / 60, ",".join(leg_tags)
    return None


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


FERRY_DETOUR = 1.6  # a ferry "route" longer than this times the straight line went round by road instead


def main():
    missing_only = "--missing-only" in sys.argv[1:]
    trip_path, _ = trip_files(slug_arg("usage: python3 scripts/build_routes.py <slug> [--missing-only]"))
    trip = load(trip_path)
    places = trip["places"]
    ll = lambda x: tuple(places[x]["ll"]) if isinstance(x, str) else tuple(x)

    updated = 0
    for k, day in enumerate(trip["days"]):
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
                if mode == "drive":
                    pts, km, mins = osrm_route(pts_in, "driving")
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
                    pts, km, mins = osrm_route(pts_in, "driving")
                    straight = path_km(pts_in)
                    if km > FERRY_DETOUR * straight:
                        print(f"WARN {day['date']} ferry {s['path']}: no mapped ferry lane ({km:.0f} km vs "
                              f"{straight:.0f} km straight); left as a straight line")
                        continue
                    src = "osm ferry lane"
                elif mode in ("train", "metro", "tram"):
                    res = transit_route(pts_in)
                    if res:
                        pts, km, mins, tags = res
                        src = f"transit({tags})"
                    else:
                        pts, km, mins = osrm_route(pts_in, "driving")
                        src = "train->drive"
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
