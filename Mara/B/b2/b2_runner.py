"""Persistent, stage-blind CLI & Python runner for MARA Leg B — Stage B2 (Target Tree).

Enforces:
- Python >= 3.12 runtime (rejects 3.11.x and earlier; never downgrades requirement)
- Byte-for-byte SHA-256 verification of untouched common.py, b1_decouple.py, and b2_target_tree.py
- Strict raw-text & candidate blindness (never reads store_dir/b1/sidecar.json)
- P2 upstream precondition (B1 must be SEALED with intact b1_result & b1_seal_receipt)
- Strict separation of Start (execute -> PASS, b3_ready=False) and Approve (freeze -> SEALED, b3_ready=True, LOCAL_ONLY)
- Explicit branch_assignments required at dispatch (never hardcodes 'ops')
Pure Python 3.12 stdlib only.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys
from typing import Any

B_ROOT = Path(__file__).resolve().parent.parent
if str(B_ROOT) not in sys.path:
    sys.path.insert(0, str(B_ROOT))

EXPECTED_COMMON_SHA256 = "c960a884362ee6d8412e5e4e3924d7ad51eabd47fb1542eacb0274f735a0de7f"
EXPECTED_B1_SHA256 = "dc3947504084381b079465d47b02964fd240e8859d7878ec4ab2b9ec20f3406e"
EXPECTED_B2_SHA256 = "6369d663c6d282314f91622ad5e6e73f9ff585c46058bfc27b34fd17a856a8f6"


def _file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_b2_runtime_and_sources() -> dict[str, Any]:
    """Verify Python >= 3.12 and that untouched sources are byte-for-byte intact."""
    major, minor = sys.version_info.major, sys.version_info.minor
    if (major, minor) < (3, 12):
        raise RuntimeError(f"Python 3.12+ required; got {major}.{minor}")

    sources: dict[str, Any] = {}
    for name, expected in (
        ("common.py", EXPECTED_COMMON_SHA256),
        ("b1_decouple.py", EXPECTED_B1_SHA256),
        ("b2_target_tree.py", EXPECTED_B2_SHA256),
    ):
        root = B_ROOT if name == "common.py" else B_ROOT / ("b1" if name.startswith("b1_") else "b2")
        path = root / name
        actual = _file_sha256(path)
        sources[name] = {"path": str(path), "expected": expected, "actual": actual, "verified": actual == expected}

    failed = [n for n, v in sources.items() if not v["verified"]]
    if failed:
        raise ValueError(f"Untouched source verification failed for: {failed}")

    return {
        "runtime": {"python_version": sys.version.split()[0], "python_executable": sys.executable},
        "sources": sources,
    }


def _load_b2_modules() -> tuple:
    """Load all runtime modules with pinned local B imports (absolute from B_ROOT)."""
    from b2.b2_target_tree import (
        B2AccessControl,
        B2AccessDeniedError,
        B2DispatchError,
        B2Host,
        B2ResolutionError,
        B2StateError,
        B2ValidationError,
        REQUIRED_B2_GRANTS,
        compute_frozen_tree_sha256,
        prepare_dispatch,
        resolve_frozen_address,
    )
    from common import (
        atomic_write_json,
        canonical_json_sha256,
        strict_json_load_file,
        strict_json_loads,
        utc_now_iso,
    )
    return (
        B2AccessControl,
        B2AccessDeniedError,
        B2DispatchError,
        B2Host,
        B2ResolutionError,
        B2StateError,
        B2ValidationError,
        REQUIRED_B2_GRANTS,
        compute_frozen_tree_sha256,
        prepare_dispatch,
        resolve_frozen_address,
        atomic_write_json,
        canonical_json_sha256,
        strict_json_load_file,
        strict_json_loads,
        utc_now_iso,
    )


def status_b2(store_dir: str | Path | None = None) -> dict[str, Any]:
    """Report runtime verification, B1 state, and B2 persisted state (no mutations)."""
    try:
        verify_b2_runtime_and_sources()
    except (RuntimeError, ValueError) as exc:
        return {"ok": False, "chamber": "B2", "errorType": type(exc).__name__, "error": str(exc)}

    store = Path(store_dir) if store_dir is not None else Path("b_store")
    b1_state = "MISSING"
    b1_sealed = False
    if (store / "b1" / "b1_seal_receipt.json").exists():
        b1_sealed = True
        b1_state = "SEALED"
    elif (store / "b1" / "b1_result.json").exists():
        b1_state = "PASS"

    b2_state = "MISSING"
    b2_sealed = False
    frozen_sha: str | None = None
    if (store / "b2" / "b2_freeze_receipt.json").exists():
        b2_sealed = True
        b2_state = "SEALED"
        try:
            from common import strict_json_load_file

            frozen_sha = strict_json_load_file(store / "b2" / "b2_freeze_receipt.json")["frozen_b2"]["frozen_tree_sha256"]
        except Exception:
            frozen_sha = None
    elif (store / "b2" / "b2_result.json").exists():
        b2_state = "PASS"

    return {
        "ok": True,
        "chamber": "B2",
        "runtime": {
            "python_version": sys.version.split()[0],
            "python_executable": sys.executable,
        },
        "b1_state": b1_state,
        "b1_sealed": b1_sealed,
        "b2_state": b2_state,
        "b2_sealed": b2_sealed,
        "frozen_tree_sha256": frozen_sha,
    }


def execute_b2(store_dir: str | Path, payload: dict | None = None) -> dict[str, Any]:
    """Execute B2 against persisted SEALED B1 result; Start only — never seals, never dispatches."""
    from common import B2IntegrityError

    payload = payload or {}
    store = Path(store_dir)
    b1_dir = store / "b1"
    b2_dir = store / "b2"

    try:
        verify_b2_runtime_and_sources()
        (
            B2AccessControl,
            B2AccessDeniedError,
            _,
            B2Host,
            _,
            B2StateError,
            B2ValidationError,
            REQUIRED_B2_GRANTS,
            _,
            _,
            _,
            atomic_write_json,
            canonical_json_sha256,
            strict_json_load_file,
            _,
            utc_now_iso,
        ) = _load_b2_modules()
    except Exception as exc:
        return {"ok": False, "status": "FAIL", "errorType": type(exc).__name__, "error": str(exc)}

    grants = payload.get("grants")
    ac = B2AccessControl(grants=frozenset(grants)) if grants is not None else B2AccessControl()

    try:
        if not (b1_dir / "b1_seal_receipt.json").exists():
            raise B2StateError("Cannot execute B2: B1 is not SEALED (missing b1_seal_receipt.json)")
        if not (b1_dir / "b1_result.json").exists():
            raise B2StateError("Cannot execute B2: missing persisted b1_result.json")

        b1_result = strict_json_load_file(b1_dir / "b1_result.json")
        b1_seal_receipt = strict_json_load_file(b1_dir / "b1_seal_receipt.json")

        # Verify b1_result byte-for-byte digest against the seal receipt
        expected_digest = b1_seal_receipt.get("b1_result_sha256")
        if not expected_digest:
            raise B2IntegrityError("Missing b1_result_sha256 in b1_seal_receipt.json")
        actual_digest = canonical_json_sha256(b1_result)
        if actual_digest != expected_digest:
            raise B2IntegrityError("Persisted b1_result.json digest mismatch against seal receipt")

        sealed_envelope = strict_json_load_file(b1_dir / "sealed_a_envelope.json")
        admitted_sha = payload.get("admitted_target_text_sha256") or sealed_envelope.get("original_content_sha256")

        host = B2Host(ac)
        b2_result = host.execute(sealed_envelope, "SEALED", b1_result, admitted_sha)
        b2_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_json(b2_dir / "b2_result.json", b2_result)
        return {
            "ok": True,
            "status": b2_result["state"],
            "b3_ready": b2_result.get("state") == "SEALED",
            "sealed": b2_result.get("state") == "SEALED",
            "shared_library_checked_in": False,
            "approval_scope": "UNAPPROVED_STAGED_LOCAL",
            "b2_result": b2_result,
            "generated_at": utc_now_iso(),
        }
    except Exception as exc:
        return {"ok": False, "status": "FAIL", "errorType": type(exc).__name__, "error": str(exc)}


def freeze_b2(store_dir: str | Path) -> dict[str, Any]:
    """Approve a PASS B2 tree: SEALED, b3_ready=True, LOCAL_ONLY. Re-freezing fails closed."""
    store = Path(store_dir)
    b2_dir = store / "b2"
    b2_result_path = b2_dir / "b2_result.json"
    freeze_receipt_path = b2_dir / "b2_freeze_receipt.json"

    try:
        verify_b2_runtime_and_sources()
        (
            _,
            _,
            _,
            B2Host,
            _,
            B2StateError,
            _,
            _,
            compute_frozen_tree_sha256,
            _,
            _,
            atomic_write_json,
            canonical_json_sha256,
            strict_json_load_file,
            _,
            utc_now_iso,
        ) = _load_b2_modules()
    except Exception as exc:
        return {"ok": False, "status": "FAIL", "errorType": type(exc).__name__, "error": str(exc)}

    if freeze_receipt_path.exists():
        return {"ok": False, "status": "SEALED", "errorType": "B2StateError", "error": "B2 tree already SEALED"}

    try:
        b2_result = strict_json_load_file(b2_result_path)
        expected = compute_frozen_tree_sha256(b2_result.get("root_role", ""), b2_result.get("nodes", {}))
        if expected != b2_result.get("frozen_tree_sha256"):
            from common import B2IntegrityError

            raise B2IntegrityError("Local b2_result.json frozen_tree_sha256 mismatch")
        if b2_result.get("state") != "PASS":
            raise B2StateError(f"Cannot freeze B2 from state {b2_result.get('state')!r}; must be PASS")

        frozen_b2 = dict(b2_result)
        frozen_b2["state"] = "SEALED"
        receipt = {
            "frozen_b2": frozen_b2,
            "frozen_tree_sha256": frozen_b2["frozen_tree_sha256"],
            "approved_at": utc_now_iso(),
            "approval_scope": "LOCAL_ONLY",
        }
        atomic_write_json(freeze_receipt_path, receipt)
        return {
            "ok": True,
            "status": "SEALED",
            "b3_ready": True,
            "sealed": True,
            "shared_library_checked_in": False,
            "approval_scope": "LOCAL_ONLY",
            "frozen_b2": frozen_b2,
        }
    except Exception as exc:
        return {"ok": False, "status": "FAIL", "errorType": type(exc).__name__, "error": str(exc)}


def dispatch_b2(store_dir: str | Path, payload: dict | None = None) -> dict[str, Any]:
    """Prepare the explicit dispatch split for a SEALED B2 tree. Never defaults to 'ops'."""
    payload = payload or {}
    store = Path(store_dir)
    b2_dir = store / "b2"
    freeze_receipt_path = b2_dir / "b2_freeze_receipt.json"

    try:
        verify_b2_runtime_and_sources()
        (
            _,
            _,
            B2DispatchError,
            _,
            _,
            B2StateError,
            _,
            _,
            _,
            prepare_dispatch,
            _,
            atomic_write_json,
            _,
            strict_json_load_file,
            _,
            _,
        ) = _load_b2_modules()
    except Exception as exc:
        return {"ok": False, "status": "HOLD", "errorType": type(exc).__name__, "error": str(exc)}

    if not freeze_receipt_path.exists():
        return {
            "ok": False,
            "status": "HOLD",
            "errorType": "B2StateError",
            "error": "Cannot dispatch: B2 tree is not SEALED (missing b2_freeze_receipt.json)",
        }

    try:
        frozen_b2 = strict_json_load_file(freeze_receipt_path)["frozen_b2"]
        branch_assignments = payload.get("branch_assignments") or {}
        person_json_addresses = set(payload.get("person_json_addresses") or [])
        dispatch = prepare_dispatch(
            frozen_b2,
            branch_assignments,
            person_json_addresses=person_json_addresses,
            corpus_url=payload.get("corpus_url") or "",
        )
        return {
            "ok": True,
            "status": "DISPATCH_PREPARED",
            "approval_scope": "LOCAL_ONLY",
            "dispatch": dispatch,
        }
    except Exception as exc:
        return {"ok": False, "status": "HOLD", "errorType": type(exc).__name__, "error": str(exc)}


def resolve_b2_address(store_dir: str | Path, payload: dict | None = None) -> dict[str, Any]:
    """Resolve one frozen target-tree address (Cube planes rejected; unknown raises)."""
    payload = payload or {}
    store = Path(store_dir)
    freeze_receipt_path = store / "b2" / "b2_freeze_receipt.json"

    try:
        verify_b2_runtime_and_sources()
        (
            _,
            _,
            _,
            _,
            B2ResolutionError,
            _,
            _,
            _,
            _,
            _,
            resolve_frozen_address,
            _,
            _,
            strict_json_load_file,
            _,
            _,
        ) = _load_b2_modules()
    except Exception as exc:
        return {"ok": False, "errorType": type(exc).__name__, "error": str(exc)}

    try:
        if not freeze_receipt_path.exists():
            raise B2ResolutionError("Cannot resolve: B2 tree is not SEALED (missing b2_freeze_receipt.json)")

        address = payload.get("address") or payload.get("target_address")
        frozen_b2 = strict_json_load_file(freeze_receipt_path)["frozen_b2"]
        node = resolve_frozen_address(frozen_b2, address)
        return {"ok": True, "address": address, "node": node}
    except Exception as exc:
        return {"ok": False, "errorType": type(exc).__name__, "error": str(exc)}


def main() -> int:
    parser = argparse.ArgumentParser(description="MARA Leg B — Stage B2 (Target Tree) runner")
    parser.add_argument("--action", choices=["status", "execute", "freeze", "dispatch", "resolve"], required=True)
    parser.add_argument("--store-dir", type=str, default="b_store")
    parser.add_argument("--input", type=str, default="{}")
    args = parser.parse_args()

    try:
        verify_b2_runtime_and_sources()
    except Exception as exc:
        print(json.dumps({"ok": False, "errorType": type(exc).__name__, "error": str(exc)}))
        return 2

    _, _, _, _, _, _, _, _, _, _, _, _, _, _, strict_json_loads, _ = _load_b2_modules()

    if args.action == "status":
        result = status_b2(args.store_dir)
    else:
        try:
            payload = strict_json_loads(args.input)
        except Exception as exc:
            print(json.dumps({"ok": False, "errorType": type(exc).__name__, "error": str(exc)}))
            return 2
        if args.action == "execute":
            result = execute_b2(args.store_dir, payload)
        elif args.action == "freeze":
            result = freeze_b2(args.store_dir)
        elif args.action == "dispatch":
            result = dispatch_b2(args.store_dir, payload)
        elif args.action == "resolve":
            result = resolve_b2_address(args.store_dir, payload)

    print(json.dumps(result, indent=2, default=str))
    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    raise SystemExit(main())
