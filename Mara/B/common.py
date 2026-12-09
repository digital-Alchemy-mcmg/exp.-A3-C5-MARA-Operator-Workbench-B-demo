"""Shared pure Python 3 stdlib utilities for MARA Leg B (B1-B5)."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
from typing import Any


class DuplicateKeyError(ValueError):
    """Raised when strict JSON parsing detects duplicate object keys."""


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def strict_json_loads(raw_text: str) -> Any:
    """Parse JSON while rejecting duplicate keys at every nesting level."""
    def _reject_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        obj: dict[str, Any] = {}
        for key, value in pairs:
            if key in obj:
                raise DuplicateKeyError(f"Duplicate JSON key detected: {key!r}")
            obj[key] = value
        return obj

    return json.loads(raw_text, object_pairs_hook=_reject_duplicates)


def strict_json_load_file(path: Path) -> Any:
    return strict_json_loads(path.read_text(encoding="utf-8"))


def utf8_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def canonical_sort(obj: Any) -> Any:
    """Recursively sort dict keys (matching JS string key sort) while preserving list order."""
    if isinstance(obj, dict):
        return {k: canonical_sort(obj[k]) for k in sorted(obj.keys())}
    if isinstance(obj, list):
        return [canonical_sort(item) for item in obj]
    return obj


def canonical_json_sha256(obj: Any) -> str:
    compact = json.dumps(canonical_sort(obj), separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(compact.encode("utf-8")).hexdigest()


def atomic_write_json(target_path: Path, data: Any) -> None:
    """Write JSON atomically via temp file + os.replace()."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_suffix(target_path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp_path, target_path)
