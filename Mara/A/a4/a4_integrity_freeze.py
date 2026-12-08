"""MARA Leg A — Stage A4: Integrity, Reconciliation & Freeze (Scout_A4_A5_Build_Spec.md §2, §4).

Recomputes A1/A2/A3 commitments (or OPERATOR_SUPPLIED_TEXT manual intake commitments),
reconciles 1:1 observations and indexes via sidecar_url, blocks tampered/expired sidecars
and forged cross-mode artifacts, and freezes SCOUT_A4_SUBMISSION_v1 (READY_FOR_A5 / INSPECTION_ONLY).
Pure Python 3.12 stdlib only.
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
import sys
from typing import Any
import uuid

_PARENT = str(Path(__file__).resolve().parent.parent)
if _PARENT not in sys.path:
    sys.path.insert(0, _PARENT)

from a3.a3_evidence_processor import (
    INGRESS_MODE_AUTOMATED,
    INGRESS_MODE_MANUAL,
    VALID_INGRESS_MODES,
    ScoutArtifactStore,
)
from common import canonical_json_sha256, utf8_sha256, utc_now_iso


def verify_and_freeze(
    store: ScoutArtifactStore,
    a1_disk: dict[str, Any] | None,
    a2_intake_ref: dict[str, Any],
    a3_result: dict[str, Any],
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    failed_checks: list[str] = []

    # 1. Recompute intake commitment and determine explicit ingress_mode
    a2_intake = store.get_artifact(a2_intake_ref)
    if canonical_json_sha256(a2_intake, exclude_top_key="intake_sha256") != a2_intake.get("intake_sha256"):
        failed_checks.append("Intake intake_sha256 mismatch")

    ingress_mode = a2_intake.get("ingress_mode", INGRESS_MODE_AUTOMATED)
    if ingress_mode not in VALID_INGRESS_MODES:
        failed_checks.append(f"Unsupported ingress_mode: {ingress_mode!r}")

    # 2. Mode-specific upstream commitments (fail-closed; never forge A1/A2 artifacts)
    if ingress_mode == INGRESS_MODE_AUTOMATED:
        if a1_disk is None:
            failed_checks.append("Missing A1 disk for A1_A2_AUTOMATED ingress")
        elif canonical_json_sha256(a1_disk, exclude_top_key="disk_sha256") != a1_disk.get("disk_sha256"):
            failed_checks.append("A1 disk_sha256 mismatch")
    elif ingress_mode == INGRESS_MODE_MANUAL:
        if a1_disk is not None:
            failed_checks.append("Unexpected A1 disk supplied for OPERATOR_SUPPLIED_TEXT ingress")
        for forged_key in ("disk_id", "disk_sha256", "dispatch_id", "runner_id", "execution_status"):
            if a2_intake.get(forged_key) is not None:
                failed_checks.append(f"Forged A1/A2 field {forged_key!r} present in manual intake")
        raw_sub_ref = a2_intake.get("raw_submission_ref")
        if not raw_sub_ref:
            failed_checks.append("Missing raw_submission_ref for OPERATOR_SUPPLIED_TEXT ingress")
        else:
            raw_sub = store.get_artifact(raw_sub_ref)
            raw_text = raw_sub.get("raw_posting")
            if raw_sub.get("source_kind") != INGRESS_MODE_MANUAL:
                failed_checks.append("Manual raw submission source_kind mismatch")
            if not isinstance(raw_text, str) or not raw_text.strip():
                failed_checks.append("Manual raw submission missing raw_posting")
            elif not (
                utf8_sha256(raw_text)
                == raw_sub.get("raw_posting_sha256")
                == a2_intake.get("raw_posting_sha256")
            ):
                failed_checks.append("Manual raw_posting SHA-256 mismatch (tampered submission)")
            else:
                parsed = a2_intake.get("parsed_records", [])
                if len(parsed) != 1 or parsed[0].get("raw_posting") != raw_text:
                    failed_checks.append("Manual parsed_record raw_posting mismatch vs raw submission")

    # 3. Resolve sidecar strictly via sidecar_url in Traveling Envelope
    envelope = store.get_artifact(a3_result["envelope_ref"])
    if envelope.get("ingress_mode", INGRESS_MODE_AUTOMATED) != ingress_mode:
        failed_checks.append("Envelope ingress_mode mismatch vs intake")
    if ingress_mode == INGRESS_MODE_MANUAL and envelope.get("disk_id") is not None:
        failed_checks.append("Unexpected disk_id on manual Traveling Envelope")

    sidecar_url = envelope.get("sidecar_url")
    if not sidecar_url:
        failed_checks.append("Missing sidecar_url in Traveling Envelope")
        sidecar_res = {"outcome": "SIDECAR_MISSING", "data": None}
    else:
        sidecar_res = store.resolve_sidecar_url(sidecar_url, now_utc=now_utc)
        if sidecar_res["outcome"] != "ACTIVE":
            failed_checks.append(f"Sidecar unavailable: {sidecar_res['outcome']}")

    sidecar = sidecar_res.get("data")
    if sidecar is not None:
        if canonical_json_sha256(sidecar) != envelope.get("sidecar_sha256"):
            failed_checks.append("Sidecar SHA-256 mismatch (tampered sidecar)")
        if canonical_json_sha256(sidecar) != a3_result["a3_receipt"].get("sidecar_sha256"):
            failed_checks.append("A3 receipt sidecar_sha256 mismatch")

        # 1:1 observation & index reconciliation
        obs_list = sidecar.get("observations", [])
        parsed = a2_intake.get("parsed_records", [])
        if len(obs_list) != len(parsed):
            failed_checks.append("Observation count mismatch vs intake")
        by_uuid = sidecar.get("indexes", {}).get("by_observation_uuid", {})
        if len(by_uuid) != len(obs_list):
            failed_checks.append("Index by_observation_uuid count mismatch")
        for idx, (obs, orig_rec) in enumerate(zip(obs_list, parsed)):
            if obs.get("record_index") != idx:
                failed_checks.append(f"record_index mismatch at {idx}")
            if by_uuid.get(obs.get("observation_uuid")) != idx:
                failed_checks.append(f"UUID index mismatch at {idx}")
            if obs.get("preserved_parsed_payload") != orig_rec:
                failed_checks.append(f"Payload mismatch vs intake source at {idx}")

    if failed_checks:
        blocked_receipt = {
            "stage": "A4",
            "ingress_mode": ingress_mode,
            "status": "BLOCKED",
            "failed_checks": failed_checks,
            "timestamp": utc_now_iso(),
        }
        return {
            "status": "BLOCKED",
            "a4_submission_ref": None,
            "blocked_receipt": blocked_receipt,
        }

    # Freeze snapshot
    submission_id = f"SUB-A4-{uuid.uuid4().hex[:8]}"
    envelope["stage_state"] = "READY_FOR_A5"
    frozen_env_ref = store.put_artifact(f"{envelope['envelope_id']}_a4_frozen", envelope)

    submission = {
        "schema_version": "SCOUT_A4_SUBMISSION_v1",
        "submission_id": submission_id,
        "ingress_mode": ingress_mode,
        "manual_submission_id": a2_intake.get("submission_id"),
        "status": "READY_FOR_A5",
        "mode": "INSPECTION_ONLY",
        "disk_id": a1_disk["disk_id"] if a1_disk is not None else None,
        "disk_sha256": a1_disk["disk_sha256"] if a1_disk is not None else None,
        "run_id": a2_intake["run_id"],
        "a2_intake_ref": a2_intake_ref,
        "a3_receipt_ref": a3_result["a3_receipt_ref"],
        "producer_actor_id": envelope["producer_actor_id"],
        "sidecar_url": sidecar_url,
        "sidecar_sha256": envelope["sidecar_sha256"],
        "frozen_envelope_ref": frozen_env_ref,
        "record_count": len(sidecar["observations"]),
        "timestamp": utc_now_iso(),
    }
    submission["submission_sha256"] = canonical_json_sha256(submission, exclude_top_key="submission_sha256")
    sub_ref = store.put_artifact(submission_id, submission)
    return {
        "status": "READY_FOR_A5",
        "a4_submission_ref": sub_ref,
        "submission": submission,
    }
