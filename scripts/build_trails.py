"""Draw real OpenStreetMap trails for the hikes in a trip pulled to this laptop (docs/trips/<slug>/trip.json).

A hike stop (or an optional hike in a day's "options") lists the points the walk passes through in "trail":
[[lat, lon], ...], start to finish. This loads the footways, paths, tracks and steps around them from the OpenStreetMap
API, snaps each point to the trail network, follows the real trails between them, and stores the line in "geom".

Usage (then scripts/plan.sh push <slug> "trail maps"):
  python3 scripts/build_trails.py <slug>            # hikes with a "trail" and no line yet
  python3 scripts/build_trails.py <slug> --force    # redraw every hike with a "trail"
"""

import heapq
import json
import sys
import time
import urllib.request

from tripdata import dist_km, encode, load, save, slug_arg, trip_files

UA = {"User-Agent": "trip-planner/1.0 (personal trip page)", "Accept": "application/json"}
WALK_HW = {"path", "footway", "steps", "track", "bridleway", "pedestrian", "cycleway", "service", "unclassified", "tertiary", "residential"}


DRIVE_HW = {"track", "service", "unclassified", "tertiary", "residential"}


def load_osm_graph(bbox, drive=False):
    """The paths in bbox, or with drive=True the small roads and gravel tracks a car may use."""
    min_lon, min_lat, max_lon, max_lat = bbox
    url = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={min_lon:.5f},{min_lat:.5f},{max_lon:.5f},{max_lat:.5f}"
    req = urllib.request.Request(url, headers=UA)
    last_err = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                data = json.load(r)
            break
        except Exception as e:
            last_err = e
            if attempt < 2:
                time.sleep(2 * (attempt + 1))
    else:
        raise last_err
    nodes = {}
    for el in data["elements"]:
        if el["type"] == "node":
            nodes[el["id"]] = (el["lat"], el["lon"])
    adj = {}
    for el in data["elements"]:
        if el["type"] != "way":
            continue
        tags = el.get("tags", {})
        hw = tags.get("highway")
        if hw not in (DRIVE_HW if drive else WALK_HW):
            continue
        if drive and tags.get("motor_vehicle", tags.get("access")) in ("no", "private"):
            continue
        # Prefer genuine footpaths/trails slightly over paved roads when parallel
        penalty = 1.0 if hw in {"path", "footway", "steps", "track"} else 1.25
        nds = [n for n in el.get("nodes", []) if n in nodes]
        for a, b in zip(nds, nds[1:]):
            d = dist_km(nodes[a], nodes[b]) * penalty
            adj.setdefault(a, []).append((b, d))
            adj.setdefault(b, []).append((a, d))
    return nodes, adj


def nearest_node(pt, nodes, adj):
    best_id, best_d = None, 1e9
    for nid in adj:
        d = dist_km(pt, nodes[nid])
        if d < best_d:
            best_id, best_d = nid, d
    return best_id


def shortest_path(start, goal, nodes, adj):
    pq = [(0.0, start)]
    cost = {start: 0.0}
    prev = {}
    while pq:
        c, u = heapq.heappop(pq)
        if u == goal:
            break
        if c > cost.get(u, 1e9):
            continue
        for v, w in adj.get(u, ()):
            nc = c + w
            if nc < cost.get(v, 1e9):
                cost[v] = nc
                prev[v] = u
                heapq.heappush(pq, (nc, v))
    if goal not in cost:
        return [nodes[start], nodes[goal]]
    cur, rev = goal, [goal]
    while cur in prev:
        cur = prev[cur]
        rev.append(cur)
    rev.reverse()
    return [nodes[n] for n in rev]


def route_trail(waypoints, pad=0.015):
    lats = [p[0] for p in waypoints]
    lons = [p[1] for p in waypoints]
    bbox = (min(lons) - pad, min(lats) - pad, max(lons) + pad, max(lats) + pad)
    nodes, adj = load_osm_graph(bbox)
    if not adj:
        return waypoints, sum(dist_km(a, b) for a, b in zip(waypoints, waypoints[1:]))
    snapped = [nearest_node(p, nodes, adj) for p in waypoints]
    full = []
    for a, b in zip(snapped, snapped[1:]):
        seg = shortest_path(a, b, nodes, adj)
        full.extend(seg if not full else seg[1:])
    # Thin points to ~25 m spacing so polylines stay crisp and compact
    thin = [full[0]]
    for p in full[1:-1]:
        if dist_km(thin[-1], p) >= 0.025:
            thin.append(p)
    thin.append(full[-1])
    total_km = sum(dist_km(a, b) for a, b in zip(full, full[1:]))
    return thin, total_km


def main():
    force = "--force" in sys.argv
    trip_path, _ = trip_files(slug_arg("usage: python3 scripts/build_trails.py <slug> [--force]"))
    trip = load(trip_path)
    hikes = []
    for day in trip["days"]:
        hikes += [(day["date"], s.get("place", ""), s) for s in day.get("segs", []) if s.get("t") == "stop" and s.get("kind") == "hike"]
        hikes += [(day["date"], o.get("place", ""), o) for o in day.get("options", [])]
    for d, place, h in hikes:
        if len(h.get("trail") or []) < 2 or (h.get("geom") and not force):
            continue
        pts, km = route_trail([tuple(p) for p in h["trail"]])
        h["geom"] = encode(pts)
        print(f"{d} {place:<20} -> {len(pts):3d} pts, {km:5.2f} km", flush=True)
        time.sleep(0.3)
    save(trip_path, trip)
    print("Updated hike trails in", trip_path)


if __name__ == "__main__":
    main()
