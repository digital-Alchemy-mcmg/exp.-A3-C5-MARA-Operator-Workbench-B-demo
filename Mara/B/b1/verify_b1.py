"""Pure-stdlib verifier for MARA Leg B — Stage B1 (Decouple) & b1_runner.py."""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

B_ROOT = Path(__file__).resolve().parent.parent
if str(B_ROOT) not in sys.path:
    sys.path.insert(0, str(B_ROOT))

from b1.b1_decouple import run_acceptance_tests
from b1.b1_runner import execute_b1, seal_b1, status_b1, verify_b1_runtime_and_sources
from common import strict_json_load_file, utf8_sha256

RAW_POSTING = (
    "🚀 Operations Supervisor needed for 2nd shift warehouse logistics and inventory audits in Wixom MI. "
    "Must lead team scheduling and daily safety huddles."
)


def _valid_payload() -> dict:
    sha = utf8_sha256(RAW_POSTING)
    return {
        "expected_run_id": "RUN-B1-PASS1",
        "expected_target_id": "TGT-B1-PASS1",
        "expected_candidate_id": "CAND-B1-PASS1",
        "sealed_a_envelope": {
            "run_id": "RUN-B1-PASS1",
            "target_id": "TGT-B1-PASS1",
            "candidate_id": "CAND-B1-PASS1",
            "original_content_sha256": sha,
            "Z_state": {"target_id": "TGT-B1-PASS1"},
            "A_scout": {
                "requirements_taxonomy": [
                    {
                        "requirement_id": "req-hard-001",
                        "label": "Operations Supervisor",
                        "classification": "HARD_REQUIREMENT",
                        "wording": "Operations Supervisor",
                    },
                    {
                        "requirement_id": "req-hard-002",
                        "label": "Inventory Audits",
                        "classification": "HARD_REQUIREMENT",
                        "wording": "",
                    },
                    {
                        "requirement_id": "req-soft-001",
                        "label": "Kubernetes Architect",
                        "classification": "SOFT_REQUIREMENT",
                        "wording": "Kubernetes Architect",
                    },
                ],
                "keyword_lexicon": ["warehouse", "logistics"],
            },
        },
        "sidecar": {
            "sidecar_id": "SC-B1-PASS1",
            "status": "ACTIVE",
            "raw_posting": RAW_POSTING,
            "raw_posting_sha256": sha,
        },
    }


class TestLegB1Pass1(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="mara_b1_pass1_")
        self.store_dir = Path(self._tmp.name) / "b_store"

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_01_runtime_312_and_untouched_source_hashes(self) -> None:
        info = verify_b1_runtime_and_sources()
        self.assertTrue(info["sources"]["common.py"]["verified"])
        self.assertTrue(info["sources"]["b1_decouple.py"]["verified"])
        run_acceptance_tests()

    def test_02_execute_stages_locally_without_sealing_or_claiming_shared_library(self) -> None:
        res = execute_b1(self.store_dir, _valid_payload())
        self.assertTrue(res["ok"])
        self.assertEqual(res["status"], "PASS")
        self.assertFalse(res["sealed"])
        self.assertFalse(res["shared_library_checked_in"])
        self.assertEqual(res["approval_scope"], "UNAPPROVED_STAGED_LOCAL")

        b1_res = res["b1_result"]
        self.assertEqual(b1_res["receipt"]["tag_count"], 3)
        self.assertEqual(b1_res["receipt"]["matched_count"], 2)
        self.assertEqual(b1_res["receipt"]["unmatched_count"], 1)
        self.assertEqual(b1_res["tags"][0]["span_start"], 3)
        self.assertEqual(b1_res["tags"][2]["span_start"], 0)
        self.assertEqual(b1_res["tags"][2]["span_end"], 0)
        self.assertEqual(b1_res["tags"][2]["source_excerpt"], "")
        self.assertFalse((self.store_dir / "b1" / "b1_seal_receipt.json").exists())

    def test_03_seal_transitions_pass_to_sealed_local_only(self) -> None:
        exec_res = execute_b1(self.store_dir, _valid_payload())
        self.assertTrue(exec_res["ok"])

        seal_res = seal_b1(self.store_dir)
        self.assertTrue(seal_res["ok"])
        self.assertEqual(seal_res["status"], "SEALED")
        self.assertTrue(seal_res["sealed"])
        self.assertEqual(seal_res["approval_scope"], "LOCAL_ONLY")
        self.assertFalse(seal_res["shared_library_checked_in"])
        self.assertTrue((self.store_dir / "b1" / "b1_seal_receipt.json").exists())

        # Re-sealing already SEALED state fails closed
        re_seal = seal_b1(self.store_dir)
        self.assertFalse(re_seal["ok"])
        self.assertEqual(re_seal["errorType"], "B1StateError")

    def test_04_seal_without_execute_fails_closed(self) -> None:
        res = seal_b1(self.store_dir)
        self.assertFalse(res["ok"])
        self.assertEqual(res["errorType"], "B1StateError")

    def test_05_3way_sha_mismatch_and_no_captured_text_aliasing(self) -> None:
        pl = _valid_payload()
        sha = pl["sealed_a_envelope"]["original_content_sha256"]
        pl["sealed_a_envelope"]["original_content_sha256"] = "0" * 64
        pl["sealed_a_envelope"]["captured_text_sha256"] = sha

        res = execute_b1(self.store_dir, pl)
        self.assertFalse(res["ok"])
        self.assertEqual(res["status"], "FAIL")
        self.assertEqual(res["errorType"], "B1IngressError")
        self.assertFalse((self.store_dir / "b1" / "b1_result.json").exists())

    def test_06_candidate_material_in_b1_rejected(self) -> None:
        pl = _valid_payload()
        pl["sealed_a_envelope"]["person_json"] = {"legal_name": "Jane Doe"}
        res = execute_b1(self.store_dir, pl)
        self.assertFalse(res["ok"])
        self.assertEqual(res["errorType"], "B1IngressError")

    def test_07_missing_grants_rejected_with_zero_partial_files(self) -> None:
        pl = _valid_payload()
        pl["grants"] = []
        res = execute_b1(self.store_dir, pl)
        self.assertFalse(res["ok"])
        self.assertEqual(res["errorType"], "B1AccessDeniedError")
        self.assertFalse((self.store_dir / "b1" / "b1_result.json").exists())

    def test_08_tampered_local_b1_result_blocked_at_seal(self) -> None:
        execute_b1(self.store_dir, _valid_payload())
        res_path = self.store_dir / "b1" / "b1_result.json"
        data = strict_json_load_file(res_path)
        data["tags"][0]["requirement_label"] = "TAMPERED"
        res_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

        seal_res = seal_b1(self.store_dir)
        self.assertFalse(seal_res["ok"])
        self.assertEqual(seal_res["status"], "BLOCKED")
        self.assertEqual(seal_res["errorType"], "B1IntegrityError")

    def test_09_cli_duplicate_json_key_rejected_and_status_works(self) -> None:
        proc_status = subprocess.run(
            [sys.executable, "-I", "-B", str(B_ROOT / "b1" / "b1_runner.py"), "--action", "status", "--store-dir", str(self.store_dir)],
            capture_output=True,
            text=True,
            check=True,
        )
        st = json.loads(proc_status.stdout)
        self.assertTrue(st["ok"])
        self.assertEqual(st["chamber"], "B1")

        proc_dup = subprocess.run(
            [sys.executable, "-I", "-B", str(B_ROOT / "b1" / "b1_runner.py"), "--action", "execute", "--store-dir", str(self.store_dir)],
            input='{"x": 1, "x": 2}',
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc_dup.returncode, 2)
        dup_out = json.loads(proc_dup.stdout)
        self.assertEqual(dup_out["errorType"], "DuplicateKeyError")

    def test_10_manual_ingress_lineage_accepted(self) -> None:
        manual_posting = (
            "Operations Manager — Northbridge Hospitality Group\n"
            "Manage daily operations, coordinate employee schedules, and maintain food safety."
        )
        manual_sha = utf8_sha256(manual_posting)
        manual_payload = {
            "expected_run_id": "RUN-MAN-001",
            "expected_target_id": "TGT-RUN-MAN-001",
            "expected_candidate_id": "CAND-MAN-001",
            "sealed_a_envelope": {
                "run_id": "RUN-MAN-001",
                "job_uuid": "71045a05-df8f-57ba-ab94-947e73d7720d",
                "target_id": "TGT-RUN-MAN-001",
                "candidate_id": "CAND-MAN-001",
                "ingress_mode": "OPERATOR_SUPPLIED_TEXT",
                "disk_id": None,
                "disk_sha256": None,
                "dispatch_id": None,
                "sidecar_id": "SC-RUN-MAN-001",
                "sidecar_path": "SC-RUN-MAN-001.json",
                "original_content_sha256": manual_sha,
                "Z_state": {"target_id": "TGT-RUN-MAN-001"},
                "A_scout": {
                    "company": None,
                    "title": None,
                    "source_url": None,
                    "requirements_taxonomy": [
                        {
                            "requirement_id": "req-hard-001",
                            "label": "Daily Operations",
                            "classification": "HARD_REQUIREMENT",
                            "wording": "daily operations",
                        },
                        {
                            "requirement_id": "req-soft-001",
                            "label": "Food Safety",
                            "classification": "SOFT_REQUIREMENT",
                            "wording": "food safety",
                        },
                    ],
                },
            },
            "sidecar": {
                "sidecar_id": "SC-RUN-MAN-001",
                "version": 1,
                "status": "ACTIVE",
                "raw_posting": manual_posting,
                "raw_posting_sha256": manual_sha,
            },
        }

        exec_res = execute_b1(self.store_dir, manual_payload)
        self.assertTrue(exec_res["ok"])
        self.assertEqual(exec_res["status"], "PASS")
        self.assertFalse(exec_res["sealed"])
        self.assertFalse(exec_res["shared_library_checked_in"])

        persisted_env = strict_json_load_file(Path(exec_res["store_refs"]["envelope_path"]))
        self.assertEqual(persisted_env["ingress_mode"], "OPERATOR_SUPPLIED_TEXT")
        self.assertIsNone(persisted_env["disk_id"])
        self.assertIsNone(persisted_env["disk_sha256"])
        self.assertIsNone(persisted_env["dispatch_id"])
        self.assertIsNone(persisted_env["A_scout"]["company"])
        self.assertIsNone(persisted_env["A_scout"]["title"])
        self.assertIsNone(persisted_env["A_scout"]["source_url"])

        b1_res = exec_res["b1_result"]
        self.assertEqual(b1_res["run_id"], "RUN-MAN-001")
        self.assertEqual(b1_res["target_id"], "TGT-RUN-MAN-001")
        self.assertEqual(b1_res["receipt"]["tag_count"], 2)
        self.assertEqual(b1_res["receipt"]["matched_count"], 2)
        self.assertEqual(b1_res["receipt"]["unmatched_count"], 0)
        self.assertEqual(b1_res["receipt"]["target_source_sha256"], manual_sha)

        seal_res = seal_b1(self.store_dir)
        self.assertTrue(seal_res["ok"])
        self.assertEqual(seal_res["status"], "SEALED")
        self.assertTrue(seal_res["sealed"])
        self.assertEqual(seal_res["approval_scope"], "LOCAL_ONLY")
        self.assertFalse(seal_res["shared_library_checked_in"])
        self.assertEqual(seal_res["seal_receipt"]["target_source_sha256"], manual_sha)


if __name__ == "__main__":
    st = status_b1()
    print(f"Verified Python {st['runtime']['python_version']} ({st['runtime']['python_executable']})")
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(TestLegB1Pass1)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests_run": result.testsRun, "passed": result.wasSuccessful()}))
    if not result.wasSuccessful():
        sys.exit(1)
    print("ALL_B1_RUNNER_VERIFICATION_TESTS_PASSED")
