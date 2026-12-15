"""List the Chinese text in docs/trip.json that the English page needs, and which are still untranslated.

Translations live in docs/i18n/en.json as {"中文原文": "English"}, keyed by the exact Chinese string,
so reordering or editing other parts of the plan never breaks them. A changed sentence simply shows
in Chinese on the English page until it's translated again.

  python3 scripts/i18n_strings.py            # writes plan/i18n-todo.json with the untranslated strings
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def resolve_paths(arg: str | None) -> tuple[Path, Path, Path]:
    if not arg:
        return ROOT / "docs/trip.json", ROOT / "docs/i18n/en.json", ROOT / "plan/i18n-todo.json"
    for base in (ROOT / "docs/trips" / arg, ROOT / "docs/static" / arg, Path(arg)):
        if (base / "trip.json").exists():
            en_p = (base / "en.json") if (base / "en.json").exists() and not (base / "i18n/en.json").exists() else (base / "i18n/en.json")
            return base / "trip.json", en_p, ROOT / f"plan/i18n-todo-{Path(arg).name}.json"
    return ROOT / "docs/trips" / arg / "trip.json", ROOT / "docs/trips" / arg / "i18n/en.json", ROOT / f"plan/i18n-todo-{arg}.json"

# keys whose values are data, not prose
SKIP = {"ll", "geom", "date", "start", "end", "c", "kind", "mode", "path", "place", "stay", "wx", "id", "opens",
        "color", "tz", "center", "zoom", "climate", "local", "en", "zh", "from", "to", "km", "mins", "route",
        "routeMode", "dates", "hot", "draft", "gid", "after"}
CJK = re.compile(r"[㐀-鿿]")


def strings(node, key=None, out=None):
    out = [] if out is None else out
    if isinstance(node, dict):
        for k, v in node.items():
            if k in SKIP:
                continue
            if k == "links" or k == "sources":  # [name, url]: only the name is text
                for pair in v:
                    strings(pair[0], k, out)
                continue
            strings(v, k, out)
    elif isinstance(node, list):
        for v in node:
            strings(v, key, out)
    elif isinstance(node, str) and CJK.search(node):
        out.append(node)
    return out


def main():
    trip_file, en_file, todo_file = resolve_paths(sys.argv[1] if len(sys.argv) > 1 else None)
    trip = json.loads(trip_file.read_text())
    # place and country names are handled by the names switch (local spelling), so skip "places"/"countries"
    found = strings({k: v for k, v in trip.items() if k not in ("places", "countries")})
    # kind labels are keyed by names like "stay" and "start" that SKIP drops elsewhere, so add them directly
    found += [v for v in trip.get("kinds", {}).values() if CJK.search(v)]
    # a place's story (history, fun facts) is ordinary text, unlike its names
    found += strings([p.get("story", []) for p in trip.get("places", {}).values()])
    # the long deep-dive article ([heading, text] like story); its sources ([title, url]) need no English
    found += strings([p.get("guide", []) for p in trip.get("places", {}).values()])
    # a place's card extras (timeline, things to look for, hook, house rules, notice, safety box) and a country's
    # driving rules are ordinary text too
    found += strings([[p.get(k) for k in ("era", "look", "hook", "rules", "notice", "safety") if p.get(k)]
                      for p in trip.get("places", {}).values()])
    found += strings([c.get("driveRules", []) for c in trip.get("countries", {}).values()])
    found = list(dict.fromkeys(found))
    have = json.loads(en_file.read_text()) if en_file.exists() else {}
    todo = [s for s in found if s not in have]
    todo_file.parent.mkdir(exist_ok=True)
    todo_file.write_text(json.dumps(todo, ensure_ascii=False, indent=1))
    stale = [k for k in have if k not in set(found)]
    print(f"{len(found)} strings, {len(found) - len(todo)} translated, {len(todo)} to do -> {todo_file.relative_to(ROOT)}"
          + (f"; {len(stale)} translations no longer used" if stale else ""))


if __name__ == "__main__":
    main()
