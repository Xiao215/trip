"""Check a trip's plan on this laptop (docs/trips/<slug>/) the way the server will before accepting it.

  python3 scripts/check_trip.py <slug>

Exits 0 when scripts/plan.sh new/push would accept it, else lists what to fix.
"""

import sys

from tripdata import load, slug_arg, trip_files
from plan import REQUIRED, check, derive_shape, zh_strings


def main():
    slug = slug_arg("usage: python3 scripts/check_trip.py <slug>")
    trip_file, en_file = trip_files(slug)
    trip = load(trip_file)
    en = load(en_file) if en_file.exists() else {}
    errors = [f"missing required top-level field: {f}" for f in REQUIRED if f not in trip]
    if not errors:
        errors = check(trip, derive_shape(trip))
        missing = sorted(s for s in zh_strings(trip) if s not in en)
        errors += [f"no English in i18n/en.json for: {s}" for s in missing]
    if errors:
        print(f"{slug}: {len(errors)} problem(s)")
        for e in errors:
            print("  -", e)
        sys.exit(1)
    days = trip.get("days", [])
    print(f"{slug}: OK ({len(trip['places'])} places, {len(days)} days, {sum(len(d.get('segs', [])) for d in days)} stops and moves)")


if __name__ == "__main__":
    main()
