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
from __future__ import annotations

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


class B2IntegrityError(ValueError):
    """Raised when persisted B1 or B2 artifacts fail SHA-256 integrity checks."""


def _file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_b2_runtime_and_sources() -> dict[str, Any]:
    if sys.version_info < (3, 12):
        raise RuntimeError(
            f"Python 3.12+ required for MARA Leg B; active interpreter is "
            f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro} ({sys.executable})"
        )

    common_path = B_ROOT / "common.py"
    b1_path = B_ROOT / "b1" / "b1_decouple.py"
    b2_path = B_ROOT / "b2" / "b2_target_tree.py"
    if not common_path.exists() or not b1_path.exists() or not b2_path.exists():
        raise FileNotFoundError("Missing Mara/B/common.py, b1/b1_decouple.py, or b2/b2_target_tree.py")

    common_sha = _file_sha256(common_path)
    b1_sha = _file_sha256(b1_path)
    b2_sha = _file_sha256(b2_path)
    if common_sha != EXPECTED_COMMON_SHA256:
        raise RuntimeError(f"Mara/B/common.py SHA-256 mismatch: {common_sha} != {EXPECTED_COMMON_SHA256}")
    if b1_sha != EXPECTED_B1_SHA256:
        raise RuntimeError(f"Mara/B/b1/b1_decouple.py SHA-256 mismatch: {b1_sha} != {EXPECTED_B1_SHA256}")
    if b2_sha != EXPECTED_B2_SHA256:
        raise RuntimeError(f"Mara/B/b2/b2_target_tree.py SHA-256 mismatch: {b2_sha} != {EXPECTED_B2_SHA256}")

    return {
        "python_executable": sys.executable,
        "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "declared_runtime": "Python 3.12.x",
        "exact_312": sys.version_info[:2] == (3, 12),
        "sources": {
            "common.py": {"path": str(common_path), "sha256": common_sha, "verified": True},
            "b1_decouple.py": {"path": str(b1_path), "sha256": b1_sha, "verified": True},
            "b2_target_tree.py": {"path": str(b2_path), "sha256": b2_sha, "verified": True},
        },
    }


def _load_b2_modules():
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
    from common import atomic_write_json, canonical_json_sha256, strict_json_load_file, strict_json_loads, utc_now_iso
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


def status_b2(store_dir: Path | None = None) -> dict[str, Any]:
    runtime = verify_b2_runtime_and_sources()
    b1_state = None
    b2_state = None
    if store_dir is not None:
        b1_state_path = Path(store_dir) / "b1" / "b1_host_state.json"
        b2_state_path = Path(store_dir) / "b2" / "b2_host_state.json"
        if b1_state_path.exists():
            b1_state = json.loads(b1_state_path.read_text(encoding="utf-8"))
        if b2_state_path.exists():
            b2_state = json.loads(b2_state_path.read_text(encoding="utf-8"))
    return {
        "ok": True,
        "chamber": "B2",
        "runtime": runtime,
        "upstream": "SEALED B1Result + SealedAEnvelope (raw-text & candidate-blind)",
        "downstream": "B3 Binding (Not connected / awaiting frozen B2)",
        "b1_store_state": b1_state,
        "store_state": b2_state,
    }


def execute_b2(store_dir: Path, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    runtime = verify_b2_runtime_and_sources()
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

    opts = payload or {}
    b1_dir = Path(store_dir) / "b1"
    b2_dir = Path(store_dir) / "b2"
    b2_dir.mkdir(parents=True, exist_ok=True)
    b2_result_path = b2_dir / "b2_result.json"
    b2_state_path = b2_dir / "b2_host_state.json"
    freeze_receipt_path = b2_dir / "b2_freeze_receipt.json"
    dispatch_path = b2_dir / "b2_dispatch.json"

    for stale_path in (freeze_receipt_path, dispatch_path):
        if stale_path.exists():
            stale_path.unlink()

    # Load upstream B1 state strictly without reading b1/sidecar.json (raw-text blindness)
    b1_state_path = b1_dir / "b1_host_state.json"
    b1_result_path = b1_dir / "b1_result.json"
    b1_env_path = b1_dir / "sealed_a_envelope.json"
    b1_seal_path = b1_dir / "b1_seal_receipt.json"

    b1_status = "READY"
    b1_result: dict[str, Any] = {}
    sealed_a_envelope: dict[str, Any] = {}
    admitted_sha = ""

    if b1_state_path.exists():
        b1_host_state = strict_json_load_file(b1_state_path)
        b1_status = str(b1_host_state.get("state") or "READY")
        if b1_status == "SEALED":
            if not b1_result_path.exists() or not b1_env_path.exists() or not b1_seal_path.exists():
                return {
                    "ok": False,
                    "chamber": "B2",
                    "status": "BLOCKED",
                    "errorType": B2IntegrityError.__name__,
                    "message": "B1 reports SEALED but required sealed B1 artifacts are missing.",
                    "runtime": runtime,
                }
            b1_result = strict_json_load_file(b1_result_path)
            b1_seal_receipt = strict_json_load_file(b1_seal_path)
            if canonical_json_sha256(b1_result) != b1_host_state.get("b1_result_sha256"):
                return {
                    "ok": False,
                    "chamber": "B2",
                    "status": "BLOCKED",
                    "errorType": B2IntegrityError.__name__,
                    "message": "B1 b1_result.json SHA-256 mismatch against sealed B1 host state.",
                    "runtime": runtime,
                }
            if b1_seal_receipt.get("b1_result_sha256") != b1_host_state.get("b1_result_sha256"):
                return {
                    "ok": False,
                    "chamber": "B2",
                    "status": "BLOCKED",
                    "errorType": B2IntegrityError.__name__,
                    "message": "B1 seal receipt digest mismatch.",
                    "runtime": runtime,
                }
            sealed_a_envelope = strict_json_load_file(b1_env_path)
            admitted_sha = str(
                opts.get("admitted_target_text_sha256")
                if opts.get("admitted_target_text_sha256") is not None
                else sealed_a_envelope.get("original_content_sha256", "")
            )
        else:
            if b1_result_path.exists():
                b1_result = strict_json_load_file(b1_result_path)
            if b1_env_path.exists():
                sealed_a_envelope = strict_json_load_file(b1_env_path)
                admitted_sha = str(
                    opts.get("admitted_target_text_sha256")
                    if opts.get("admitted_target_text_sha256") is not None
                    else sealed_a_envelope.get("original_content_sha256", "")
                )

    grants = opts.get("grants")
    ac = B2AccessControl(grants=set(grants)) if grants is not None else B2AccessControl(grants=set(REQUIRED_B2_GRANTS))
    host = B2Host(access_control=ac)

    try:
        b2_result = host.execute(
            sealed_a_envelope=sealed_a_envelope,
            b1_host_or_state=b1_status,
            b1_result=b1_result,
            admitted_target_text_sha256=admitted_sha,
        )
    except (B2AccessDeniedError, B2StateError, B2ValidationError, Exception) as exc:
        if b2_result_path.exists():
            b2_result_path.unlink()
        fail_state = {
            "chamber": "B2",
            "state": host.state,
            "b3_ready": host.b3_ready,
            "sealed": False,
            "shared_library_checked_in": False,
            "approval_scope": "NONE",
            "errorType": type(exc).__name__,
            "error": str(exc),
            "timestamp": utc_now_iso(),
        }
        atomic_write_json(b2_state_path, fail_state)
        return {
            "ok": False,
            "chamber": "B2",
            "status": host.state,
            "b3_ready": False,
            "errorType": type(exc).__name__,
            "message": str(exc),
            "runtime": runtime,
            "store_refs": {"b2_dir": str(b2_dir), "state_path": str(b2_state_path)},
        }

    atomic_write_json(b2_result_path, b2_result)
    b2_sha = canonical_json_sha256(b2_result)
    host_state = {
        "chamber": "B2",
        "state": host.state,
        "b3_ready": host.b3_ready,
        "sealed": False,
        "shared_library_checked_in": False,
        "approval_scope": "UNAPPROVED_STAGED_LOCAL",
        "run_id": b2_result["run_id"],
        "target_id": b2_result["target_id"],
        "frozen_tree_sha256": b2_result["frozen_tree_sha256"],
        "b2_result_sha256": b2_sha,
        "executed_at": b2_result["receipt"]["timestamp"],
    }
    atomic_write_json(b2_state_path, host_state)

    return {
        "ok": True,
        "chamber": "B2",
        "status": host.state,
        "b3_ready": host.b3_ready,
        "sealed": False,
        "shared_library_checked_in": False,
        "approval_scope": "UNAPPROVED_STAGED_LOCAL",
        "b2_result": b2_result,
        "frozen_tree_sha256": b2_result["frozen_tree_sha256"],
        "runtime": runtime,
        "store_refs": {
            "b2_dir": str(b2_dir),
            "result_path": str(b2_result_path),
            "state_path": str(b2_state_path),
        },
    }


def freeze_b2(store_dir: Path) -> dict[str, Any]:
    runtime = verify_b2_runtime_and_sources()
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

    b2_dir = Path(store_dir) / "b2"
    b2_state_path = b2_dir / "b2_host_state.json"
    b2_result_path = b2_dir / "b2_result.json"
    freeze_receipt_path = b2_dir / "b2_freeze_receipt.json"

    if not b2_state_path.exists() or not b2_result_path.exists():
        host = B2Host()
        try:
            host.freeze()
        except B2StateError as exc:
            return {
                "ok": False,
                "chamber": "B2",
                "status": "FAIL",
                "b3_ready": False,
                "errorType": "B2StateError",
                "message": str(exc),
                "runtime": runtime,
            }

    host_state = strict_json_load_file(b2_state_path)
    if host_state.get("state") != "PASS":
        return {
            "ok": False,
            "chamber": "B2",
            "status": host_state.get("state", "FAIL"),
            "b3_ready": bool(host_state.get("b3_ready", False)),
            "errorType": "B2StateError",
            "message": f"Cannot freeze B2 from persisted state {host_state.get('state')!r}; must be PASS.",
            "runtime": runtime,
        }

    b2_result = strict_json_load_file(b2_result_path)
    if canonical_json_sha256(b2_result) != host_state.get("b2_result_sha256"):
        return {
            "ok": False,
            "chamber": "B2",
            "status": "BLOCKED",
            "b3_ready": False,
            "errorType": B2IntegrityError.__name__,
            "message": "b2_result.json SHA-256 mismatch against persisted host state (tampered local payload).",
            "runtime": runtime,
        }

    recomputed_tree_sha = compute_frozen_tree_sha256(b2_result["root_role"], b2_result["nodes"])
    if recomputed_tree_sha != b2_result.get("frozen_tree_sha256"):
        return {
            "ok": False,
            "chamber": "B2",
            "status": "BLOCKED",
            "b3_ready": False,
            "errorType": B2IntegrityError.__name__,
            "message": "frozen_tree_sha256 recomputation mismatch against B2 nodes.",
            "runtime": runtime,
        }

    host = B2Host()
    host.state = "PASS"
    host.b3_ready = False
    host.result = b2_result
    frozen_b2 = host.freeze()

    atomic_write_json(b2_result_path, frozen_b2)
    frozen_at = utc_now_iso()
    freeze_receipt = {
        "stage": "B2",
        "state": host.state,
        "b3_ready": host.b3_ready,
        "frozen_at": frozen_at,
        "run_id": frozen_b2["run_id"],
        "target_id": frozen_b2["target_id"],
        "frozen_tree_sha256": frozen_b2["frozen_tree_sha256"],
        "node_count": frozen_b2["receipt"]["node_count"],
        "hard_core_count": frozen_b2["receipt"]["hard_core_count"],
        "organizational_count": frozen_b2["receipt"]["organizational_count"],
        "approval_scope": "LOCAL_ONLY",
        "shared_library_checked_in": False,
        "storage_location": str(b2_result_path),
    }
    atomic_write_json(freeze_receipt_path, freeze_receipt)

    host_state["state"] = host.state
    host_state["b3_ready"] = host.b3_ready
    host_state["sealed"] = True
    host_state["frozen_at"] = frozen_at
    host_state["b2_result_sha256"] = canonical_json_sha256(frozen_b2)
    host_state["approval_scope"] = "LOCAL_ONLY"
    host_state["shared_library_checked_in"] = False
    atomic_write_json(b2_state_path, host_state)

    return {
        "ok": True,
        "chamber": "B2",
        "status": host.state,
        "b3_ready": host.b3_ready,
        "sealed": True,
        "approval_scope": "LOCAL_ONLY",
        "shared_library_checked_in": False,
        "frozen_b2": frozen_b2,
        "freeze_receipt": freeze_receipt,
        "runtime": runtime,
        "store_refs": {
            "b2_dir": str(b2_dir),
            "result_path": str(b2_result_path),
            "state_path": str(b2_state_path),
            "freeze_receipt_path": str(freeze_receipt_path),
        },
    }


def dispatch_b2(store_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    runtime = verify_b2_runtime_and_sources()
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

    b2_dir = Path(store_dir) / "b2"
    b2_result_path = b2_dir / "b2_result.json"
    dispatch_path = b2_dir / "b2_dispatch.json"

    frozen_b2 = strict_json_load_file(b2_result_path) if b2_result_path.exists() else {}
    branch_assignments = payload.get("branch_assignments")
    if branch_assignments is None:
        branch_assignments = {}
    if not isinstance(branch_assignments, dict):
        return {
            "ok": False,
            "chamber": "B2",
            "status": "HOLD",
            "errorType": "B2DispatchError",
            "message": "branch_assignments must be a dict mapping B2 addresses to branches.",
            "runtime": runtime,
        }
    person_addrs = set(payload.get("person_json_addresses") or [])
    corpus_url = str(payload.get("corpus_url") or "")

    try:
        dispatch = prepare_dispatch(
            frozen_b2=frozen_b2,
            branch_assignments=branch_assignments,
            person_json_addresses=person_addrs,
            corpus_url=corpus_url,
        )
    except (B2StateError, B2DispatchError) as exc:
        if dispatch_path.exists():
            dispatch_path.unlink()
        return {
            "ok": False,
            "chamber": "B2",
            "status": "HOLD",
            "errorType": type(exc).__name__,
            "message": str(exc),
            "runtime": runtime,
        }

    atomic_write_json(dispatch_path, dispatch)
    return {
        "ok": True,
        "chamber": "B2",
        "status": "DISPATCH_PREPARED",
        "dispatch": dispatch,
        "runtime": runtime,
        "store_refs": {"dispatch_path": str(dispatch_path)},
    }


def resolve_b2_address(store_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    runtime = verify_b2_runtime_and_sources()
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

    b2_result_path = Path(store_dir) / "b2" / "b2_result.json"
    if not b2_result_path.exists():
        return {
            "ok": False,
            "chamber": "B2",
            "status": "BLOCKED",
            "errorType": "B2StateError",
            "message": "No B2 tree found in store_dir.",
            "runtime": runtime,
        }
    frozen_b2 = strict_json_load_file(b2_result_path)
    address = payload.get("address", "")
    try:
        node = resolve_frozen_address(frozen_b2, address)
    except B2ResolutionError as exc:
        return {
            "ok": False,
            "chamber": "B2",
            "status": "REJECTED",
            "errorType": "B2ResolutionError",
            "message": str(exc),
            "runtime": runtime,
        }
    return {
        "ok": True,
        "chamber": "B2",
        "status": "RESOLVED",
        "node": node,
        "runtime": runtime,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="MARA B2 Target Tree Runner")
    parser.add_argument("--action", choices=("status", "execute", "freeze", "dispatch", "resolve"), required=True)
    parser.add_argument("--store-dir", type=Path, default=None)
    parser.add_argument("--input", type=Path, default=None)
    args = parser.parse_args()

    try:
        if args.action == "status":
            out = status_b2(args.store_dir)
        elif args.action == "freeze":
            if args.store_dir is None:
                raise ValueError("--store-dir is required for freeze")
            out = freeze_b2(args.store_dir)
        else:
            if args.store_dir is None:
                raise ValueError(f"--store-dir is required for {args.action}")
            _, _, _, _, _, _, _, _, _, _, _, _, _, _, strict_json_loads, _ = _load_b2_modules()
            raw_text = args.input.read_text(encoding="utf-8") if args.input else sys.stdin.read()
            payload = strict_json_loads(raw_text) if raw_text.strip() else {}
            if args.action == "execute":
                out = execute_b2(args.store_dir, payload)
            elif args.action == "dispatch":
                out = dispatch_b2(args.store_dir, payload)
            else:
                out = resolve_b2_address(args.store_dir, payload)
    except Exception as exc:
        print(json.dumps({
            "ok": False,
            "chamber": "B2",
            "status": "BLOCKED",
            "errorType": type(exc).__name__,
            "message": str(exc),
        }, indent=2))
        return 2

    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
