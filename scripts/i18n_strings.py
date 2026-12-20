"""List the Chinese text in a trip's plan that the English page needs, and which of it is still untranslated.

Translations live in docs/trips/<slug>/i18n/en.json as {"中文原文": "English"}, keyed by the exact Chinese string, so
reordering or editing other parts of the plan never breaks them. A changed sentence shows in Chinese on the English
page until it's translated again. The list is the same one the server checks a new plan against (plan.zh_strings).
A plan written only in English needs no en.json at all.

  python3 scripts/i18n_strings.py <slug>     # writes plan/i18n-todo-<slug>.json with the untranslated strings
"""
import json

from tripdata import ROOT, load, slug_arg, trip_files

from plan import zh_strings  # backend/plan.py (tripdata puts backend/ on the path)


def main():
    slug = slug_arg("usage: python3 scripts/i18n_strings.py <slug>")
    trip_file, en_file = trip_files(slug)
    found = sorted(zh_strings(load(trip_file)))
    have = load(en_file) if en_file.exists() else {}
    todo = [s for s in found if s not in have]
    todo_file = ROOT / "plan" / f"i18n-todo-{slug}.json"
    todo_file.parent.mkdir(exist_ok=True)
    todo_file.write_text(json.dumps(todo, ensure_ascii=False, indent=1), encoding="utf-8")
    stale = set(have) - set(found)
    print(f"{len(found)} strings, {len(found) - len(todo)} translated, {len(todo)} to do -> {todo_file.relative_to(ROOT)}"
          + (f"; {len(stale)} translations no longer used" if stale else ""))


if __name__ == "__main__":
    main()
