"""Persistent, stage-blind CLI & Python runner for MARA Leg B — Stage B1 (Decouple).

Enforces:
- Python >= 3.12 runtime (rejects 3.11.x and earlier; never downgrades requirement)
- Byte-for-byte SHA-256 verification of untouched common.py and b1_decouple.py
- Strict separation of Start (execute -> PASS) and operator Approve (seal -> SEALED, LOCAL_ONLY)
- Zero fabrication of Shared library check-in or missing requirements_taxonomy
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


def _file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_b1_runtime_and_sources() -> dict[str, Any]:
    if sys.version_info < (3, 12):
        raise RuntimeError(
            f"Python 3.12+ required for MARA Leg B; active interpreter is "
            f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro} ({sys.executable})"
        )

    common_path = B_ROOT / "common.py"
    b1_path = B_ROOT / "b1" / "b1_decouple.py"
    if not common_path.exists() or not b1_path.exists():
        raise FileNotFoundError("Missing Mara/B/common.py or Mara/B/b1/b1_decouple.py")

    common_sha = _file_sha256(common_path)
    b1_sha = _file_sha256(b1_path)
    if common_sha != EXPECTED_COMMON_SHA256:
        raise RuntimeError(f"Mara/B/common.py SHA-256 mismatch: {common_sha} != {EXPECTED_COMMON_SHA256}")
    if b1_sha != EXPECTED_B1_SHA256:
        raise RuntimeError(f"Mara/B/b1/b1_decouple.py SHA-256 mismatch: {b1_sha} != {EXPECTED_B1_SHA256}")

    return {
        "python_executable": sys.executable,
        "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "declared_runtime": "Python 3.12.x",
        "exact_312": sys.version_info[:2] == (3, 12),
        "sources": {
            "common.py": {"path": str(common_path), "sha256": common_sha, "verified": True},
            "b1_decouple.py": {"path": str(b1_path), "sha256": b1_sha, "verified": True},
        },
    }


def _load_b1_modules():
    from b1.b1_decouple import (
        B1AccessControl,
        B1AccessDeniedError,
        B1Host,
        B1IngressError,
        B1StateError,
        REQUIRED_B1_GRANTS,
    )
    from common import atomic_write_json, canonical_json_sha256, strict_json_load_file, strict_json_loads, utc_now_iso
    return (
        B1AccessControl,
        B1AccessDeniedError,
        B1Host,
        B1IngressError,
        B1StateError,
        REQUIRED_B1_GRANTS,
        atomic_write_json,
        canonical_json_sha256,
        strict_json_load_file,
        strict_json_loads,
        utc_now_iso,
    )


def status_b1(store_dir: Path | None = None) -> dict[str, Any]:
    runtime = verify_b1_runtime_and_sources()
    store_state = None
    if store_dir is not None:
        state_path = Path(store_dir) / "b1" / "b1_host_state.json"
        if state_path.exists():
            store_state = json.loads(state_path.read_text(encoding="utf-8"))
    return {
        "ok": True,
        "chamber": "B1",
        "runtime": runtime,
        "upstream": "SEALED_A_ENVELOPE + stationary sidecar (candidate-blind)",
        "downstream": "B2 Target Tree (Not connected / awaiting sealed B1)",
        "store_state": store_state,
    }


def execute_b1(store_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    runtime = verify_b1_runtime_and_sources()
    (
        B1AccessControl,
        B1AccessDeniedError,
        B1Host,
        B1IngressError,
        B1StateError,
        REQUIRED_B1_GRANTS,
        atomic_write_json,
        canonical_json_sha256,
        _,
        _,
        utc_now_iso,
    ) = _load_b1_modules()

    b1_dir = Path(store_dir) / "b1"
    b1_dir.mkdir(parents=True, exist_ok=True)
    result_path = b1_dir / "b1_result.json"
    state_path = b1_dir / "b1_host_state.json"
    seal_path = b1_dir / "b1_seal_receipt.json"

    # Clear prior unsealed/stale output before a fresh execute attempt
    if seal_path.exists():
        seal_path.unlink()

    sealed_a_envelope = payload.get("sealed_a_envelope")
    sidecar = payload.get("sidecar")
    if not isinstance(sealed_a_envelope, dict) or not isinstance(sidecar, dict):
        return {
            "ok": False,
            "chamber": "B1",
            "status": "FAIL",
            "errorType": "B1IngressError",
            "message": "Both sealed_a_envelope (object) and sidecar (object) are required.",
            "runtime": runtime,
        }

    grants = payload.get("grants")
    ac = B1AccessControl(grants=set(grants)) if grants is not None else B1AccessControl(grants=set(REQUIRED_B1_GRANTS))
    host = B1Host(access_control=ac)

    try:
        b1_result = host.execute(
            sealed_a_envelope=sealed_a_envelope,
            sidecar=sidecar,
            expected_run_id=payload.get("expected_run_id"),
            expected_target_id=payload.get("expected_target_id"),
            expected_candidate_id=payload.get("expected_candidate_id"),
            output_path=result_path,
        )
    except (B1AccessDeniedError, B1IngressError, B1StateError, Exception) as exc:
        if result_path.exists():
            result_path.unlink()
        fail_state = {
            "chamber": "B1",
            "state": host.state,
            "sealed": False,
            "shared_library_checked_in": False,
            "approval_scope": "NONE",
            "errorType": type(exc).__name__,
            "error": str(exc),
            "timestamp": utc_now_iso(),
        }
        atomic_write_json(state_path, fail_state)
        return {
            "ok": False,
            "chamber": "B1",
            "status": host.state,
            "errorType": type(exc).__name__,
            "message": str(exc),
            "runtime": runtime,
            "store_refs": {"b1_dir": str(b1_dir), "state_path": str(state_path)},
        }

    envelope_path = b1_dir / "sealed_a_envelope.json"
    sidecar_path = b1_dir / "sidecar.json"
    atomic_write_json(envelope_path, sealed_a_envelope)
    atomic_write_json(sidecar_path, sidecar)

    b1_sha = canonical_json_sha256(b1_result)
    host_state = {
        "chamber": "B1",
        "state": host.state,
        "sealed": False,
        "shared_library_checked_in": False,
        "approval_scope": "UNAPPROVED_STAGED_LOCAL",
        "run_id": b1_result["run_id"],
        "target_id": b1_result["target_id"],
        "b1_result_sha256": b1_sha,
        "target_source_sha256": b1_result["receipt"]["target_source_sha256"],
        "executed_at": b1_result["receipt"]["timestamp"],
    }
    atomic_write_json(state_path, host_state)

    return {
        "ok": True,
        "chamber": "B1",
        "status": host.state,
        "sealed": False,
        "shared_library_checked_in": False,
        "approval_scope": "UNAPPROVED_STAGED_LOCAL",
        "b1_result": b1_result,
        "b1_result_sha256": b1_sha,
        "runtime": runtime,
        "store_refs": {
            "b1_dir": str(b1_dir),
            "envelope_path": str(envelope_path),
            "sidecar_path": str(sidecar_path),
            "result_path": str(result_path),
            "state_path": str(state_path),
        },
    }


def seal_b1(store_dir: Path) -> dict[str, Any]:
    runtime = verify_b1_runtime_and_sources()
    (
        _,
        _,
        B1Host,
        _,
        B1StateError,
        _,
        atomic_write_json,
        canonical_json_sha256,
        strict_json_load_file,
        _,
        utc_now_iso,
    ) = _load_b1_modules()

    b1_dir = Path(store_dir) / "b1"
    state_path = b1_dir / "b1_host_state.json"
    result_path = b1_dir / "b1_result.json"
    seal_path = b1_dir / "b1_seal_receipt.json"

    if not state_path.exists() or not result_path.exists():
        host = B1Host()
        try:
            host.seal()
        except B1StateError as exc:
            return {
                "ok": False,
                "chamber": "B1",
                "status": "FAIL",
                "errorType": "B1StateError",
                "message": str(exc),
                "runtime": runtime,
            }

    host_state = strict_json_load_file(state_path)
    if host_state.get("state") != "PASS":
        return {
            "ok": False,
            "chamber": "B1",
            "status": host_state.get("state", "FAIL"),
            "errorType": "B1StateError",
            "message": f"Cannot seal B1 from persisted state {host_state.get('state')!r}; must be PASS.",
            "runtime": runtime,
        }

    b1_result = strict_json_load_file(result_path)
    recomputed_sha = canonical_json_sha256(b1_result)
    if recomputed_sha != host_state.get("b1_result_sha256"):
        return {
            "ok": False,
            "chamber": "B1",
            "status": "BLOCKED",
            "errorType": "B1IntegrityError",
            "message": "b1_result.json SHA-256 mismatch against persisted host state (tampered local payload).",
            "runtime": runtime,
        }

    host = B1Host()
    host.state = "PASS"
    host.result = b1_result
    sealed_result = host.seal()

    sealed_at = utc_now_iso()
    seal_receipt = {
        "stage": "B1",
        "state": host.state,
        "sealed_at": sealed_at,
        "run_id": sealed_result["run_id"],
        "target_id": sealed_result["target_id"],
        "b1_result_sha256": recomputed_sha,
        "target_source_sha256": sealed_result["receipt"]["target_source_sha256"],
        "approval_scope": "LOCAL_ONLY",
        "shared_library_checked_in": False,
        "storage_location": str(result_path),
    }
    atomic_write_json(seal_path, seal_receipt)

    host_state["state"] = host.state
    host_state["sealed"] = True
    host_state["sealed_at"] = sealed_at
    host_state["approval_scope"] = "LOCAL_ONLY"
    host_state["shared_library_checked_in"] = False
    atomic_write_json(state_path, host_state)

    return {
        "ok": True,
        "chamber": "B1",
        "status": host.state,
        "sealed": True,
        "approval_scope": "LOCAL_ONLY",
        "shared_library_checked_in": False,
        "b1_result": sealed_result,
        "seal_receipt": seal_receipt,
        "runtime": runtime,
        "store_refs": {
            "b1_dir": str(b1_dir),
            "result_path": str(result_path),
            "state_path": str(state_path),
            "seal_receipt_path": str(seal_path),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="MARA B1 Stage-Blind Runner")
    parser.add_argument("--action", choices=("status", "execute", "seal"), required=True)
    parser.add_argument("--store-dir", type=Path, default=None)
    parser.add_argument("--input", type=Path, default=None)
    args = parser.parse_args()

    try:
        if args.action == "status":
            out = status_b1(args.store_dir)
        elif args.action == "execute":
            if args.store_dir is None:
                raise ValueError("--store-dir is required for execute")
            _, _, _, _, _, _, _, _, _, strict_json_loads, _ = _load_b1_modules()
            raw_text = args.input.read_text(encoding="utf-8") if args.input else sys.stdin.read()
            payload = strict_json_loads(raw_text)
            out = execute_b1(args.store_dir, payload)
        else:
            if args.store_dir is None:
                raise ValueError("--store-dir is required for seal")
            out = seal_b1(args.store_dir)
    except Exception as exc:
        print(json.dumps({
            "ok": False,
            "chamber": "B1",
            "status": "BLOCKED",
            "errorType": type(exc).__name__,
            "message": str(exc),
        }, indent=2))
        return 2

    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
