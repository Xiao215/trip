"""Fill in real map geometry for a trip pulled to this laptop (docs/trips/<slug>/trip.json).

- drive: OSRM driving (OpenStreetMap roads, F-roads included)
- bus:   OSRM driving (real road & tunnel routes)
- walk:  OSM Germany OSRM foot router (real streets, bridges, park paths)
- bike:  OSM Germany OSRM bike router
- train: Transitous (MOTIS) pan-European GTFS/OSM rail, metro & tram router
         (falls back to OSRM driving if no transit itinerary is returned)

Results are stored as Google encoded polylines (precision 5) in "geom", plus "km" for drives.

Usage (then scripts/plan.sh push <slug> "map routes"):
  python3 scripts/build_routes.py <slug>                 # rebuild all non-flight/ferry moves
  python3 scripts/build_routes.py <slug> --missing-only  # only fill moves currently missing geom
"""

import json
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


def main():
    missing_only = "--missing-only" in sys.argv[1:]
    trip_path, _ = trip_files(slug_arg("usage: python3 scripts/build_routes.py <slug> [--missing-only]"))
    trip = load(trip_path)
    places = trip["places"]
    ll = lambda x: tuple(places[x]["ll"]) if isinstance(x, str) else tuple(x)

    updated = 0
    for day in trip["days"]:
        for s in day["segs"]:
            if s.get("t") != "move":
                continue
            mode = s.get("mode")
            if mode not in ("drive", "bus", "walk", "bike", "train", "metro", "tram"):
                continue
            if missing_only and s.get("geom"):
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
    print(f"\nUpdated {updated} move geometries -> {trip_path}")


if __name__ == "__main__":
    main()
