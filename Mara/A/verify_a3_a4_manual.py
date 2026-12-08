"""Standalone pure-stdlib verifier for OPERATOR_SUPPLIED_TEXT manual ingress (A3 + A4).

Requires only Python stdlib + Mara/A/common.py + a3_evidence_processor.py + a4_integrity_freeze.py.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import tempfile
import unittest

A_ROOT = Path(__file__).resolve().parent
if str(A_ROOT) not in sys.path:
    sys.path.insert(0, str(A_ROOT))

from a3.a3_evidence_processor import (
    A3ProcessingError,
    INGRESS_MODE_AUTOMATED,
    INGRESS_MODE_MANUAL,
    ScoutArtifactStore,
    adapt_manual_submission_to_prepared_intake,
    process_a3,
)
from a4.a4_integrity_freeze import verify_and_freeze
from common import (
    DEFAULT_SCOUT_NAMESPACE_UUID,
    atomic_write_json,
    canonical_json_sha256,
    strict_json_loads,
    utf8_sha256,
)

RAW_POSTING = (
    "Principal Telemetry Architect - Northbridge Civic Grid\n"
    "Lead multi-region operational telemetry ingestion and deterministic approval ledgers."
)


class TestManualIngressA3A4(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="mara_a3_a4_manual_")
        self.store = ScoutArtifactStore(Path(self._tmp.name) / "store")
        self.t0 = datetime(2026, 12, 8, 8, 0, 0, tzinfo=timezone.utc)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_01_manual_submission_without_metadata_passes_a3_and_a4(self) -> None:
        intake_ref = adapt_manual_submission_to_prepared_intake(
            self.store,
            raw_posting=RAW_POSTING,
            run_id="RUN-MAN-001",
            now_utc=self.t0,
        )
        intake = self.store.get_artifact(intake_ref)
        self.assertEqual(intake["ingress_mode"], INGRESS_MODE_MANUAL)
        self.assertIsNone(intake["disk_id"])
        self.assertIsNone(intake["dispatch_id"])
        self.assertEqual(intake["raw_posting_sha256"], utf8_sha256(RAW_POSTING))

        a3_res = process_a3(
            self.store,
            intake_ref,
            namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
            operation_id="OP-MAN-1",
            producer_actor_id="operator-manual-ingress",
            now_utc=self.t0,
        )
        self.assertEqual(a3_res["ingress_mode"], INGRESS_MODE_MANUAL)
        self.assertEqual(a3_res["observation_count"], 1)

        sidecar = self.store.resolve_sidecar_url(a3_res["sidecar_url"], now_utc=self.t0)["data"]
        obs = sidecar["observations"][0]
        self.assertIsNone(obs["source_url"])
        self.assertEqual(obs["preserved_parsed_payload"]["raw_posting"], RAW_POSTING)
        self.assertIsNone(sidecar["lineage"]["disk_id"])

        a4_res = verify_and_freeze(self.store, None, intake_ref, a3_res, now_utc=self.t0)
        self.assertEqual(a4_res["status"], "READY_FOR_A5")
        self.assertEqual(a4_res["submission"]["ingress_mode"], INGRESS_MODE_MANUAL)
        self.assertIsNone(a4_res["submission"]["disk_id"])
        self.assertIsNone(a4_res["submission"]["disk_sha256"])

    def test_02_manual_submission_preserves_optional_metadata_verbatim(self) -> None:
        intake_ref = adapt_manual_submission_to_prepared_intake(
            self.store,
            raw_posting=RAW_POSTING,
            run_id="RUN-MAN-002",
            company="Northbridge Civic Grid",
            title="Principal Telemetry Architect",
            source_url="https://careers.northbridge.example/418",
            location="Seattle, WA",
            pay=None,
            now_utc=self.t0,
        )
        a3_res = process_a3(
            self.store,
            intake_ref,
            namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
            operation_id="OP-MAN-2",
            producer_actor_id="operator-manual-ingress",
            now_utc=self.t0,
        )
        sidecar = self.store.resolve_sidecar_url(a3_res["sidecar_url"], now_utc=self.t0)["data"]
        payload = sidecar["observations"][0]["preserved_parsed_payload"]
        self.assertEqual(payload["company"], "Northbridge Civic Grid")
        self.assertEqual(payload["source_url"], "https://careers.northbridge.example/418")
        self.assertIsNone(payload["pay"])
        self.assertFalse(payload["missing_url_exception"])

    def test_03_empty_raw_posting_rejected(self) -> None:
        with self.assertRaises(A3ProcessingError):
            adapt_manual_submission_to_prepared_intake(self.store, raw_posting="  \n\t ")

    def test_04_forged_a1_disk_blocked_at_a4(self) -> None:
        intake_ref = adapt_manual_submission_to_prepared_intake(
            self.store, raw_posting=RAW_POSTING, run_id="RUN-MAN-004", now_utc=self.t0
        )
        a3_res = process_a3(
            self.store,
            intake_ref,
            namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
            operation_id="OP-MAN-4",
            producer_actor_id="operator-manual-ingress",
            now_utc=self.t0,
        )
        forged_disk = {"disk_id": "FORGED-DISK", "certification": "FAKE"}
        forged_disk["disk_sha256"] = canonical_json_sha256(forged_disk, exclude_top_key="disk_sha256")
        a4_res = verify_and_freeze(self.store, forged_disk, intake_ref, a3_res, now_utc=self.t0)
        self.assertEqual(a4_res["status"], "BLOCKED")

    def test_05_forged_a1_a2_fields_on_manual_intake_rejected_at_a3(self) -> None:
        intake_ref = adapt_manual_submission_to_prepared_intake(
            self.store, raw_posting=RAW_POSTING, run_id="RUN-MAN-005", now_utc=self.t0
        )
        intake = self.store.get_artifact(intake_ref)
        intake["disk_id"] = "FORGED-DISK"
        intake["intake_sha256"] = canonical_json_sha256(intake, exclude_top_key="intake_sha256")
        atomic_write_json(Path(intake_ref["path"]), intake)
        with self.assertRaises(A3ProcessingError):
            process_a3(
                self.store,
                intake_ref,
                namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
                operation_id="OP-MAN-5",
                producer_actor_id="operator-manual-ingress",
                now_utc=self.t0,
            )

    def test_06_tampered_raw_submission_blocked_at_a4(self) -> None:
        intake_ref = adapt_manual_submission_to_prepared_intake(
            self.store, raw_posting=RAW_POSTING, run_id="RUN-MAN-006", now_utc=self.t0
        )
        a3_res = process_a3(
            self.store,
            intake_ref,
            namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
            operation_id="OP-MAN-6",
            producer_actor_id="operator-manual-ingress",
            now_utc=self.t0,
        )
        intake = self.store.get_artifact(intake_ref)
        raw_path = Path(intake["raw_submission_ref"]["path"])
        raw_sub = strict_json_loads(raw_path.read_text(encoding="utf-8"))
        raw_sub["raw_posting"] = "TAMPERED POSTING"
        atomic_write_json(raw_path, raw_sub)

        a4_res = verify_and_freeze(self.store, None, intake_ref, a3_res, now_utc=self.t0)
        self.assertEqual(a4_res["status"], "BLOCKED")

    def test_07_tampered_sidecar_blocked_at_a4(self) -> None:
        intake_ref = adapt_manual_submission_to_prepared_intake(
            self.store, raw_posting=RAW_POSTING, run_id="RUN-MAN-007", now_utc=self.t0
        )
        a3_res = process_a3(
            self.store,
            intake_ref,
            namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
            operation_id="OP-MAN-7",
            producer_actor_id="operator-manual-ingress",
            now_utc=self.t0,
        )
        sc_path = Path(self.store.resolve_sidecar_url(a3_res["sidecar_url"], now_utc=self.t0)["path"])
        sc = strict_json_loads(sc_path.read_text(encoding="utf-8"))
        sc["observations"][0]["preserved_parsed_payload"]["raw_posting"] = "TAMPERED"
        atomic_write_json(sc_path, sc)

        a4_res = verify_and_freeze(self.store, None, intake_ref, a3_res, now_utc=self.t0)
        self.assertEqual(a4_res["status"], "BLOCKED")

    def test_08_automated_mode_missing_a1_disk_blocked_at_a4(self) -> None:
        raw_a2 = {"run_id": "RUN-AUTO-1", "records": [], "execution_status": "NO_MATCH"}
        raw_ref = self.store.put_artifact("raw_a2_auto_1", raw_a2)
        intake = {
            "destination": "A3",
            "state": "PREPARED",
            "ingress_mode": INGRESS_MODE_AUTOMATED,
            "disk_id": "DISK-1",
            "cartridge_id": "CART-1",
            "payload_id": "PAY-1",
            "disk_sha256": "0" * 64,
            "run_id": "RUN-AUTO-1",
            "dispatch_id": "DSP-1",
            "runner_id": "RUNNER-1",
            "execution_status": "NO_MATCH",
            "raw_return_ref": raw_ref,
            "parsed_records": [],
            "blockers": [],
        }
        intake["intake_sha256"] = canonical_json_sha256(intake, exclude_top_key="intake_sha256")
        intake_ref = self.store.put_artifact("a2_intake_auto_1", intake)
        a3_res = process_a3(
            self.store,
            intake_ref,
            namespace_uuid=DEFAULT_SCOUT_NAMESPACE_UUID,
            operation_id="OP-AUTO-1",
            now_utc=self.t0,
        )
        a4_res = verify_and_freeze(self.store, None, intake_ref, a3_res, now_utc=self.t0)
        self.assertEqual(a4_res["status"], "BLOCKED")


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(TestManualIngressA3A4)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests_run": result.testsRun, "passed": result.wasSuccessful()}))
    if not result.wasSuccessful():
        sys.exit(1)
    print("ALL_MANUAL_A3_A4_VERIFICATION_TESTS_PASSED")
