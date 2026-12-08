"""Shared pure Python 3.12 stdlib utilities for MARA Leg A (Scout A1-A5 + Before Gate)."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
from typing import Any

DEFAULT_SCOUT_NAMESPACE_UUID = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"


class DuplicateKeyError(ValueError):
    """Raised when strict JSON parsing detects duplicate object keys."""


class MalformedSerializedInputError(ValueError):
    """Raised on malformed or duplicate-key JSON input."""


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    return utc_now().strftime("%Y-%m-%dT%H:%M:%SZ")


def strict_json_loads(raw_text: str) -> Any:
    def _reject_dups(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        obj: dict[str, Any] = {}
        for k, v in pairs:
            if k in obj:
                raise MalformedSerializedInputError(f"Duplicate JSON key: {k!r}")
            obj[k] = v
        return obj

    try:
        return json.loads(raw_text, object_pairs_hook=_reject_dups)
    except MalformedSerializedInputError:
        raise
    except Exception as exc:
        raise MalformedSerializedInputError(f"Malformed JSON: {exc}") from exc


def utf8_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def canonical_sort(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: canonical_sort(obj[k]) for k in sorted(obj.keys())}
    if isinstance(obj, list):
        return [canonical_sort(item) for item in obj]
    return obj


def canonical_json_sha256(obj: Any, exclude_top_key: str | None = None) -> str:
    target = dict(obj) if isinstance(obj, dict) else obj
    if isinstance(target, dict) and exclude_top_key and exclude_top_key in target:
        target = {k: v for k, v in target.items() if k != exclude_top_key}
    compact = json.dumps(canonical_sort(target), separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(compact.encode("utf-8")).hexdigest()


def atomic_write_json(target_path: Path, data: Any) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_suffix(target_path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp_path, target_path)
