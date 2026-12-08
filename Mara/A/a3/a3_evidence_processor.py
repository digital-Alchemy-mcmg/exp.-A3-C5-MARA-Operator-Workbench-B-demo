"""MARA Leg A — Stage A3: Inbound Staging, Evidence Processing & Traveling Envelope Initialization.

Implements Scout_A3_A5_Build_Spec.md §1-§3, GOV-A02 (UUIDv5 with pinned SCOUT_NAMESPACE_UUID),
30-day UTC sidecar lifecycle, transport retry idempotency vs deliberate replay,
strict duplicate-key rejection, and explicit OPERATOR_SUPPLIED_TEXT manual ingress
without forging A1 Disk or A2 retrieval receipts.
Pure Python 3.12 stdlib only.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
import shutil
import sys
import tempfile
from typing import Any
import uuid

_PARENT = str(Path(__file__).resolve().parent.parent)
if _PARENT not in sys.path:
    sys.path.insert(0, _PARENT)

from common import (
    DEFAULT_SCOUT_NAMESPACE_UUID,
    MalformedSerializedInputError,
    atomic_write_json,
    canonical_json_sha256,
    strict_json_loads,
    utf8_sha256,
    utc_now,
    utc_now_iso,
)

INGRESS_MODE_AUTOMATED = "A1_A2_AUTOMATED"
INGRESS_MODE_MANUAL = "OPERATOR_SUPPLIED_TEXT"
VALID_INGRESS_MODES = frozenset({INGRESS_MODE_AUTOMATED, INGRESS_MODE_MANUAL})


class MissingNamespaceError(ValueError):
    """Raised when SCOUT_NAMESPACE_UUID is missing/None (fail-closed)."""


class UnauthorizedWriterError(PermissionError):
    """Raised when an unauthenticated writer attempts A3 commit."""


class A3ProcessingError(ValueError):
    """Raised on invalid A2/manual intake, ambiguous identity, or missing artifact."""


def _parse_utc(ts_str: str) -> datetime:
    if ts_str.endswith("Z"):
        ts_str = ts_str[:-1] + "+00:00"
    return datetime.fromisoformat(ts_str).astimezone(timezone.utc)


def _normalize_optional_text(val: str | None) -> str | None:
    if val is None:
        return None
    if not isinstance(val, str):
        raise A3ProcessingError(f"Optional metadata field must be str or None, got {type(val).__name__}")
    stripped = val.strip()
    return stripped if stripped else None


class ScoutArtifactStore:
    """Local file-backed artifact store for Leg A (active sidecars, archive, envelopes, receipts)."""

    def __init__(self, root_dir: Path) -> None:
        self.root_dir = Path(root_dir)
        self.artifacts_dir = self.root_dir / "artifacts"
        self.sidecars_active_dir = self.root_dir / "sidecars_active"
        self.sidecars_archive_dir = self.root_dir / "sidecars_archive"
        self.ledger_dir = self.root_dir / "ledger"
        for d in (self.artifacts_dir, self.sidecars_active_dir, self.sidecars_archive_dir, self.ledger_dir):
            d.mkdir(parents=True, exist_ok=True)
        self._op_cache: dict[str, dict[str, Any]] = {}

    def put_artifact(self, artifact_id: str, data: dict[str, Any]) -> dict[str, Any]:
        path = self.artifacts_dir / f"{artifact_id}.json"
        atomic_write_json(path, data)
        sha = canonical_json_sha256(data, exclude_top_key="artifact_sha256")
        return {"artifact_id": artifact_id, "path": str(path), "sha256": sha}

    def get_artifact(self, ref: dict[str, Any]) -> dict[str, Any]:
        path = Path(ref["path"])
        return strict_json_loads(path.read_text(encoding="utf-8"))

    def put_sidecar(self, sidecar_id: str, data: dict[str, Any]) -> str:
        path = self.sidecars_active_dir / f"{sidecar_id}.json"
        atomic_write_json(path, data)
        return f"sidecar://{sidecar_id}"

    def resolve_sidecar_url(self, sidecar_url: str, now_utc: datetime | None = None) -> dict[str, Any]:
        if not sidecar_url.startswith("sidecar://"):
            return {"outcome": "SIDECAR_INVALID", "data": None}
        sid = sidecar_url.split("sidecar://", 1)[1]
        arch_path = self.sidecars_archive_dir / f"{sid}.json"
        if arch_path.exists():
            return {"outcome": "SIDECAR_ARCHIVED", "data": None}
        act_path = self.sidecars_active_dir / f"{sid}.json"
        if not act_path.exists():
            return {"outcome": "SIDECAR_MISSING", "data": None}
        data = strict_json_loads(act_path.read_text(encoding="utf-8"))
        now = now_utc or utc_now()
        expires_at = _parse_utc(data["expires_at_utc"])
        if now >= expires_at:
            return {"outcome": "SIDECAR_EXPIRED", "data": None}
        return {"outcome": "ACTIVE", "data": data, "path": str(act_path)}

    def sweep_expired_sidecars(self, now_utc: datetime | None = None) -> list[str]:
        now = now_utc or utc_now()
        moved: list[str] = []
        for p in sorted(self.sidecars_active_dir.glob("*.json")):
            data = strict_json_loads(p.read_text(encoding="utf-8"))
            if now >= _parse_utc(data["expires_at_utc"]):
                dest = self.sidecars_archive_dir / p.name
                if not dest.exists():
                    shutil.move(str(p), str(dest))
                    moved.append(p.stem)
                else:
                    p.unlink(missing_ok=True)
        return moved


def adapt_a2_return_to_prepared_intake(
    store: ScoutArtifactStore,
    disk: dict[str, Any],
    a2_return: dict[str, Any],
    dispatch_id: str | None = None,
    runner_id: str | None = None,
) -> dict[str, Any]:
    raw_ref = store.put_artifact(f"raw_a2_{a2_return['run_id']}_{uuid.uuid4().hex[:8]}", a2_return)
    intake = {
        "destination": "A3",
        "state": "PREPARED",
        "ingress_mode": INGRESS_MODE_AUTOMATED,
        "disk_id": disk["disk_id"],
        "cartridge_id": disk["cartridge_id"],
        "payload_id": disk["payload_id"],
        "disk_sha256": disk["disk_sha256"],
        "run_id": a2_return["run_id"],
        "dispatch_id": dispatch_id or a2_return.get("dispatch_id", "DSP-1"),
        "runner_id": runner_id or a2_return.get("runner_id", "RUNNER-1"),
        "execution_status": a2_return["execution_status"],
        "raw_return_ref": raw_ref,
        "parsed_records": list(a2_return.get("records", [])),
        "blockers": list(a2_return.get("blockers", [])),
    }
    intake["intake_sha256"] = canonical_json_sha256(intake, exclude_top_key="intake_sha256")
    return store.put_artifact(f"a2_intake_{a2_return['run_id']}_{uuid.uuid4().hex[:8]}", intake)


def adapt_manual_submission_to_prepared_intake(
    store: ScoutArtifactStore,
    raw_posting: str,
    submission_id: str | None = None,
    run_id: str | None = None,
    company: str | None = None,
    title: str | None = None,
    source_url: str | None = None,
    location: str | None = None,
    pay: str | None = None,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Capture operator-pasted posting text verbatim and stage a PREPARED A3 intake
    without forging an A1 Disk or A2 retrieval receipt.
    """
    if not isinstance(raw_posting, str) or not raw_posting.strip():
        raise A3ProcessingError("Manual submission requires non-empty raw_posting text")

    now = now_utc or utc_now()
    submitted_at = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    raw_sha = utf8_sha256(raw_posting)

    sub_id = _normalize_optional_text(submission_id) or f"SUB-MAN-{raw_sha[:8].upper()}"
    eff_run_id = _normalize_optional_text(run_id) or f"RUN-MAN-{raw_sha[:8].upper()}"
    norm_company = _normalize_optional_text(company)
    norm_title = _normalize_optional_text(title)
    norm_url = _normalize_optional_text(source_url)
    norm_location = _normalize_optional_text(location)
    norm_pay = _normalize_optional_text(pay)

    raw_submission = {
        "schema_version": "SCOUT_MANUAL_SUBMISSION_v1",
        "submission_id": sub_id,
        "run_id": eff_run_id,
        "source_kind": INGRESS_MODE_MANUAL,
        "submitted_at": submitted_at,
        "raw_posting": raw_posting,
        "raw_posting_sha256": raw_sha,
        "metadata": {
            "company": norm_company,
            "title": norm_title,
            "location": norm_location,
            "pay": norm_pay,
            "source_url": norm_url,
        },
    }
    raw_ref = store.put_artifact(f"raw_manual_{sub_id}_{uuid.uuid4().hex[:8]}", raw_submission)

    orig_obs_id = f"MAN-{sub_id}-001"
    manual_record = {
        "observation_index": 0,
        "original_observation_id": orig_obs_id,
        "source_kind": INGRESS_MODE_MANUAL,
        "submission_id": sub_id,
        "run_id": eff_run_id,
        "company": norm_company,
        "title": norm_title,
        "location": norm_location,
        "pay": norm_pay,
        "raw_posting": raw_posting,
        "posting_text_status": "operator_supplied_verbatim",
        "source_url": norm_url,
        "missing_url_exception": norm_url is None,
        "missing_url_reason": INGRESS_MODE_MANUAL if norm_url is None else None,
        "retrieval_route": None,
        "occupation_code_published": None,
        "industry_code_published": None,
        "code_verification_needed": True,
        "original_content_sha256": raw_sha,
    }

    intake = {
        "destination": "A3",
        "state": "PREPARED",
        "ingress_mode": INGRESS_MODE_MANUAL,
        "submission_id": sub_id,
        "run_id": eff_run_id,
        "submitted_at": submitted_at,
        "disk_id": None,
        "cartridge_id": None,
        "payload_id": None,
        "disk_sha256": None,
        "dispatch_id": None,
        "runner_id": None,
        "execution_status": None,
        "raw_submission_ref": raw_ref,
        "raw_posting_sha256": raw_sha,
        "parsed_records": [manual_record],
        "blockers": [],
    }
    intake["intake_sha256"] = canonical_json_sha256(intake, exclude_top_key="intake_sha256")
    return store.put_artifact(f"manual_intake_{eff_run_id}_{uuid.uuid4().hex[:8]}", intake)


def process_a3(
    store: ScoutArtifactStore,
    prepared_a2_intake_ref: dict[str, Any],
    namespace_uuid: str | None,
    operation_id: str,
    prior_a3_ref: dict[str, Any] | None = None,
    authenticated: bool = True,
    producer_actor_id: str = "spark-a3",
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    if not authenticated:
        raise UnauthorizedWriterError("Unauthenticated A3 writer rejected")
    if not namespace_uuid:
        raise MissingNamespaceError("SCOUT_NAMESPACE_UUID is required (fail-closed)")
    ns_obj = uuid.UUID(namespace_uuid)

    # Transport retry idempotency (same operation_id returns exact committed result)
    if operation_id in store._op_cache:
        return store._op_cache[operation_id]

    intake = store.get_artifact(prepared_a2_intake_ref)
    if intake.get("destination") != "A3" or intake.get("state") != "PREPARED":
        raise A3ProcessingError("Prepared intake must have destination='A3' and state='PREPARED'")

    ingress_mode = intake.get("ingress_mode", INGRESS_MODE_AUTOMATED)
    if ingress_mode not in VALID_INGRESS_MODES:
        raise A3ProcessingError(f"Unsupported ingress_mode: {ingress_mode!r}")

    parsed_records = intake.get("parsed_records", [])

    if ingress_mode == INGRESS_MODE_AUTOMATED:
        if not intake.get("disk_id") or not intake.get("dispatch_id"):
            raise A3ProcessingError("Automated intake requires disk_id and dispatch_id")
        raw_return = store.get_artifact(intake["raw_return_ref"])
        raw_records = raw_return.get("records", [])
        if len(raw_records) != len(parsed_records):
            raise A3ProcessingError("Parsed records count does not match raw A2 return")
    else:
        for forged_key in ("disk_id", "disk_sha256", "dispatch_id", "runner_id", "execution_status"):
            if intake.get(forged_key) is not None:
                raise A3ProcessingError(
                    f"Forged A1/A2 field {forged_key!r} is prohibited in {INGRESS_MODE_MANUAL} mode"
                )
        if not intake.get("submission_id") or not intake.get("raw_submission_ref"):
            raise A3ProcessingError("Manual intake requires submission_id and raw_submission_ref")
        raw_sub = store.get_artifact(intake["raw_submission_ref"])
        if raw_sub.get("source_kind") != INGRESS_MODE_MANUAL:
            raise A3ProcessingError("Manual raw submission source_kind mismatch")
        raw_text = raw_sub.get("raw_posting")
        if not isinstance(raw_text, str) or not raw_text.strip():
            raise A3ProcessingError("Manual raw submission missing non-empty raw_posting")
        if not (
            utf8_sha256(raw_text)
            == raw_sub.get("raw_posting_sha256")
            == intake.get("raw_posting_sha256")
        ):
            raise A3ProcessingError("Manual raw_posting SHA-256 mismatch")
        if len(parsed_records) != 1:
            raise A3ProcessingError("Manual intake must contain exactly 1 parsed_record")
        if parsed_records[0].get("raw_posting") != raw_text:
            raise A3ProcessingError("Manual parsed_record raw_posting drifted from raw submission")
        if parsed_records[0].get("original_content_sha256") != intake.get("raw_posting_sha256"):
            raise A3ProcessingError("Manual parsed_record original_content_sha256 mismatch")

    now = now_utc or utc_now()
    first_commit_utc = now
    if prior_a3_ref is not None:
        prior_receipt = store.get_artifact(prior_a3_ref)
        first_commit_utc = _parse_utc(prior_receipt["first_commit_utc"])

    expires_utc = first_commit_utc + timedelta(days=30)

    observations: list[dict[str, Any]] = []
    idx_uuid: dict[str, int] = {}
    idx_disk: dict[str, list[str]] = (
        {intake["disk_id"]: []} if ingress_mode == INGRESS_MODE_AUTOMATED else {}
    )
    idx_submission: dict[str, list[str]] = (
        {intake["submission_id"]: []} if ingress_mode == INGRESS_MODE_MANUAL else {}
    )
    idx_source: dict[str, str] = {}
    idx_job: dict[str, dict[str, Any]] = {}
    seen_uuids: set[str] = set()

    for i, rec in enumerate(parsed_records):
        orig_obs_id = rec.get("original_observation_id", f"OBS-{i + 1:03d}")
        src_url = rec.get("source_url") or ""
        if not src_url and not rec.get("missing_url_exception"):
            raise A3ProcessingError(f"Missing source_url on record {i} without exception")

        if ingress_mode == INGRESS_MODE_AUTOMATED:
            canonical_tuple = f"{intake['disk_id']}|{intake['dispatch_id']}|{orig_obs_id}|{src_url}"
        else:
            canonical_tuple = (
                f"{INGRESS_MODE_MANUAL}|{intake['submission_id']}|"
                f"{intake['run_id']}|{orig_obs_id}|{rec['original_content_sha256']}"
            )

        obs_uuid = str(uuid.uuid5(ns_obj, canonical_tuple))
        if obs_uuid in seen_uuids:
            raise A3ProcessingError(f"Duplicate observation UUIDv5: {obs_uuid}")
        seen_uuids.add(obs_uuid)

        obs_rec = {
            "observation_uuid": obs_uuid,
            "original_observation_id": orig_obs_id,
            "record_index": i,
            "source_url": rec.get("source_url"),
            "source_pointer": f"records[{i}]",
            "preserved_parsed_payload": dict(rec),
        }
        observations.append(obs_rec)
        idx_uuid[obs_uuid] = i
        if ingress_mode == INGRESS_MODE_AUTOMATED:
            idx_disk[intake["disk_id"]].append(obs_uuid)
        else:
            idx_submission[intake["submission_id"]].append(obs_uuid)
        if src_url:
            idx_source[src_url] = obs_uuid
        idx_job[obs_uuid] = {"company": rec.get("company"), "title": rec.get("title")}

    if ingress_mode == INGRESS_MODE_AUTOMATED:
        lineage = {
            "ingress_mode": INGRESS_MODE_AUTOMATED,
            "disk_id": intake["disk_id"],
            "disk_sha256": intake["disk_sha256"],
            "dispatch_id": intake["dispatch_id"],
            "runner_id": intake["runner_id"],
            "run_id": intake["run_id"],
            "a2_intake_sha256": intake["intake_sha256"],
        }
    else:
        lineage = {
            "ingress_mode": INGRESS_MODE_MANUAL,
            "submission_id": intake["submission_id"],
            "raw_posting_sha256": intake["raw_posting_sha256"],
            "submitted_at": intake["submitted_at"],
            "manual_intake_sha256": intake["intake_sha256"],
            "run_id": intake["run_id"],
            "disk_id": None,
            "disk_sha256": None,
            "dispatch_id": None,
            "runner_id": None,
        }

    sidecar_id = f"SC-{intake['run_id']}-{uuid.uuid4().hex[:8]}"
    sidecar_data = {
        "sidecar_id": sidecar_id,
        "version": 1,
        "first_commit_utc": first_commit_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "expires_at_utc": expires_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "lineage": lineage,
        "observations": observations,
        "indexes": {
            "by_observation_uuid": idx_uuid,
            "by_disk": idx_disk,
            "by_submission": idx_submission,
            "by_source": idx_source,
            "by_job": idx_job,
        },
    }
    sidecar_sha = canonical_json_sha256(sidecar_data)
    sidecar_url = store.put_sidecar(sidecar_id, sidecar_data)

    envelope_id = f"ENV-{intake['run_id']}-{uuid.uuid4().hex[:8]}"
    envelope = {
        "schema_version": "SCOUT_TRAVELING_ENVELOPE_v1",
        "envelope_id": envelope_id,
        "ingress_mode": ingress_mode,
        "run_id": intake["run_id"],
        "disk_id": intake.get("disk_id"),
        "submission_id": intake.get("submission_id"),
        "stage_state": "A3_COMMITTED",
        "sidecar_url": sidecar_url,
        "sidecar_sha256": sidecar_sha,
        "producer_actor_id": producer_actor_id,
        "receipt_refs": [],
    }
    env_snapshot_sha = canonical_json_sha256(envelope)
    env_ref = store.put_artifact(envelope_id, envelope)

    a3_receipt = {
        "receipt_id": f"RCP-A3-{uuid.uuid4().hex[:8]}",
        "stage": "A3",
        "ingress_mode": ingress_mode,
        "operation_id": operation_id,
        "first_commit_utc": sidecar_data["first_commit_utc"],
        "producer_actor_id": producer_actor_id,
        "a2_intake_ref": prepared_a2_intake_ref,
        "submission_id": intake.get("submission_id"),
        "sidecar_url": sidecar_url,
        "sidecar_sha256": sidecar_sha,
        "envelope_snapshot_sha256": env_snapshot_sha,
        "observation_count": len(observations),
    }
    receipt_ref = store.put_artifact(a3_receipt["receipt_id"], a3_receipt)
    envelope["receipt_refs"].append(receipt_ref)
    env_ref = store.put_artifact(envelope_id, envelope)

    result = {
        "stage": "A3",
        "ingress_mode": ingress_mode,
        "operation_id": operation_id,
        "observation_count": len(observations),
        "sidecar_url": sidecar_url,
        "sidecar_sha256": sidecar_sha,
        "envelope_ref": env_ref,
        "a3_receipt_ref": receipt_ref,
        "a3_receipt": a3_receipt,
    }
    store._op_cache[operation_id] = result
    return result


def _run_self_tests() -> None:
    from a1.a1_scout_compile import compile_certified_a1_disk
    from a2.a2_dispatch_retrieve import A2DispatchHost

    # 1. Duplicate JSON key rejection
    try:
        strict_json_loads('{"x": 1, "x": 2}')
        raise AssertionError("Duplicate JSON key should have failed")
    except MalformedSerializedInputError:
        pass

    with tempfile.TemporaryDirectory() as tmp:
        store = ScoutArtifactStore(Path(tmp))
        disk = compile_certified_a1_disk({
            "soc_code": "43-9021", "soc_alternative": "15-1299",
            "naics_code": "518210", "naics_alternative": "541690",
            "zip_code": "48393", "max_miles": 20, "min_run": 5, "max_run": 15,
        })
        a2_res = A2DispatchHost().execute_dispatch(
            disk, "RUN-A3", "DSP-1", "spark-a3",
            candidate_postings=[{
                "company": "DataCore MI", "title": "Coordinator", "location": "Wixom, MI",
                "pay": None, "raw_posting": "Coordinator in Wixom MI.", "source_url": "https://jobs.example/1",
            }],
        )
        intake_ref = adapt_a2_return_to_prepared_intake(store, disk, a2_res)

        # Unauthenticated writer
        try:
            process_a3(store, intake_ref, DEFAULT_SCOUT_NAMESPACE_UUID, "op-bad", authenticated=False)
            raise AssertionError("Unauthenticated writer should have failed")
        except UnauthorizedWriterError:
            pass

        # Transport retry vs replay
        t0 = datetime(2026, 11, 23, 19, 0, 0, tzinfo=timezone.utc)
        r1 = process_a3(store, intake_ref, DEFAULT_SCOUT_NAMESPACE_UUID, "op-1", now_utc=t0)
        r1_retry = process_a3(store, intake_ref, DEFAULT_SCOUT_NAMESPACE_UUID, "op-1", now_utc=t0)
        assert r1 == r1_retry

        r2 = process_a3(store, intake_ref, DEFAULT_SCOUT_NAMESPACE_UUID, "op-2", prior_a3_ref=r1["a3_receipt_ref"], now_utc=t0)
        assert r2["a3_receipt"]["receipt_id"] != r1["a3_receipt"]["receipt_id"]
        s1 = store.resolve_sidecar_url(r1["sidecar_url"], now_utc=t0)["data"]
        s2 = store.resolve_sidecar_url(r2["sidecar_url"], now_utc=t0)["data"]
        assert [o["observation_uuid"] for o in s1["observations"]] == [o["observation_uuid"] for o in s2["observations"]]

        # 30-day expiry & retry-safe archive sweep
        t_30 = t0 + timedelta(days=30)
        assert store.resolve_sidecar_url(r1["sidecar_url"], now_utc=t_30)["outcome"] == "SIDECAR_EXPIRED"
        moved1 = store.sweep_expired_sidecars(now_utc=t_30)
        moved2 = store.sweep_expired_sidecars(now_utc=t_30)
        assert len(moved1) == 2 and len(moved2) == 0
        assert store.resolve_sidecar_url(r1["sidecar_url"], now_utc=t_30)["outcome"] == "SIDECAR_ARCHIVED"

    print("ALL_A3_SELF_TESTS_PASSED")


if __name__ == "__main__":
    _run_self_tests()
