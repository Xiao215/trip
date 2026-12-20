"""Crash-safe file writes shared by the backend: write a temporary file beside the target, then swap it in, so a
reader never sees half a file and a crash mid-write leaves the old version in place."""

import json
import os
from pathlib import Path


def write_bytes(path: Path, data: bytes, *, private: bool = False) -> None:
    """Replace `path` with `data` in one step. `private` makes the file readable by this user only."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    if private:
        try:
            tmp.chmod(0o600)
        except OSError:
            pass
    os.replace(tmp, path)


def write_json(path: Path, obj, *, private: bool = False, indent: int | None = 1) -> None:
    write_bytes(path, json.dumps(obj, ensure_ascii=False, indent=indent).encode(), private=private)


def read_json(path: Path, default):
    """The JSON in `path`, or `default` when there's no file yet. A damaged file raises ValueError rather than being
    read as empty, so it is never silently written over."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default
