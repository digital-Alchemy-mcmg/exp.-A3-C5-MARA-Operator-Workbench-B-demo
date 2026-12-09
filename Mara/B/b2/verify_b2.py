"""Pure-stdlib verifier for MARA Leg B — Stage B2 (Target Tree) & b2_runner.py."""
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

from b1.b1_runner import execute_b1, seal_b1
from b2.b2_runner import (
    dispatch_b2,
    execute_b2,
    freeze_b2,
    resolve_b2_address,
    status_b2,
    verify_b2_runtime_and_sources,
)
from b2.b2_target_tree import (
    B2Host,
    B2ValidationError,
    compute_frozen_tree_sha256,
    run_acceptance_tests,
)
from common import strict_json_load_file, utf8_sha256

RAW_POSTING = (
    "🚀 Operations Supervisor needed for 2nd shift warehouse logistics, "
    "team scheduling, and ServSafe compliance in Wixom MI."
)


def _valid_b1_payload() -> dict:
    sha = utf8_sha256(RAW_POSTING)
    return {
        "expected_run_id": "RUN-B2-PASS2",
        "expected_target_id": "TGT-B2-PASS2",
        "expected_candidate_id": "CAND-B2-PASS2",
        "sealed_a_envelope": {
            "run_id": "RUN-B2-PASS2",
            "target_id": "TGT-B2-PASS2",
            "candidate_id": "CAND-B2-PASS2",
            "original_content_sha256": sha,
            "Z_state": {"target_id": "TGT-B2-PASS2"},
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
                        "label": "Team Scheduling",
                        "classification": "HARD_REQUIREMENT",
                        "wording": "team scheduling",
                    },
                    {
                        "requirement_id": "req-soft-001",
                        "label": "ServSafe Compliance",
                        "classification": "SOFT_REQUIREMENT",
                        "wording": "ServSafe compliance",
                    },
                ]
            },
        },
        "sidecar": {
            "sidecar_id": "SC-B2-PASS2",
            "status": "ACTIVE",
            "raw_posting": RAW_POSTING,
            "raw_posting_sha256": sha,
        },
    }


class TestLegB2Pass2(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="mara_b2_pass2_")
        self.store_dir = Path(self._tmp.name) / "b_store"

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _run_and_seal_b1(self, payload: dict | None = None) -> tuple[dict, dict]:
        pl = payload or _valid_b1_payload()
        ex = execute_b1(self.store_dir, pl)
        self.assertTrue(ex["ok"])
        sl = seal_b1(self.store_dir)
        self.assertTrue(sl["ok"])
        return ex, sl

    def test_01_runtime_312_and_untouched_source_hashes(self) -> None:
        info = verify_b2_runtime_and_sources()
        self.assertTrue(info["sources"]["common.py"]["verified"])
        self.assertTrue(info["sources"]["b1_decouple.py"]["verified"])
        self.assertTrue(info["sources"]["b2_target_tree.py"]["verified"])
        run_acceptance_tests()

    def test_02_execute_stages_pass_with_b3_ready_false_and_no_shared_checkin(self) -> None:
        self._run_and_seal_b1()
        res = execute_b2(self.store_dir)
        self.assertTrue(res["ok"])
        self.assertEqual(res["status"], "PASS")
        self.assertFalse(res["b3_ready"])
        self.assertFalse(res["sealed"])
        self.assertFalse(res["shared_library_checked_in"])
        self.assertEqual(res["approval_scope"], "UNAPPROVED_STAGED_LOCAL")

        b2_res = res["b2_result"]
        self.assertEqual(b2_res["root_role"], "Target Role: TGT-B2-PASS2")
        self.assertEqual(b2_res["receipt"]["node_count"], 3)
        self.assertEqual(b2_res["receipt"]["hard_core_count"], 2)
        self.assertEqual(b2_res["receipt"]["organizational_count"], 1)
        self.assertEqual(
            compute_frozen_tree_sha256(b2_res["root_role"], b2_res["nodes"]),
            b2_res["frozen_tree_sha256"],
        )
        nodes = b2_res["nodes"]
        self.assertEqual(nodes["node.req.hard.01"]["address"], "1.1")
        self.assertEqual(nodes["node.req.hard.01"]["classification"], "HARD_CORE")
        self.assertEqual(nodes["node.req.hard.01"]["weight"], "CRITICAL_STAR")
        self.assertEqual(nodes["node.req.hard.01"]["source_trace"]["span_start"], 3)
        self.assertEqual(nodes["node.req.hard.02"]["address"], "1.2")
        self.assertEqual(nodes["node.req.soft.01"]["address"], "2.1")
        self.assertEqual(nodes["node.req.soft.01"]["classification"], "ORGANIZATIONAL")
        self.assertEqual(nodes["node.req.soft.01"]["weight"], "STRONG_TILDE")
        self.assertFalse((self.store_dir / "b2" / "b2_freeze_receipt.json").exists())

    def test_03_freeze_transitions_pass_to_sealed_b3_ready_true_local_only(self) -> None:
        self._run_and_seal_b1()
        ex_b2 = execute_b2(self.store_dir)
        self.assertTrue(ex_b2["ok"])

        fr = freeze_b2(self.store_dir)
        self.assertTrue(fr["ok"])
        self.assertEqual(fr["status"], "SEALED")
        self.assertTrue(fr["b3_ready"])
        self.assertTrue(fr["sealed"])
        self.assertEqual(fr["approval_scope"], "LOCAL_ONLY")
        self.assertFalse(fr["shared_library_checked_in"])
        self.assertTrue((self.store_dir / "b2" / "b2_freeze_receipt.json").exists())

        # Re-freezing an already SEALED tree fails closed
        re_fr = freeze_b2(self.store_dir)
        self.assertFalse(re_fr["ok"])
        self.assertEqual(re_fr["errorType"], "B2StateError")

    def test_04_unsealed_or_missing_b1_blocked_at_b2(self) -> None:
        # Missing B1
        no_b1 = execute_b2(self.store_dir)
        self.assertFalse(no_b1["ok"])
        self.assertEqual(no_b1["errorType"], "B2StateError")

        # B1 at PASS only (not SEALED)
        execute_b1(self.store_dir, _valid_b1_payload())
        unsealed_b1 = execute_b2(self.store_dir)
        self.assertFalse(unsealed_b1["ok"])
        self.assertEqual(unsealed_b1["status"], "FAIL")
        self.assertEqual(unsealed_b1["errorType"], "B2StateError")
        self.assertFalse((self.store_dir / "b2" / "b2_result.json").exists())

        # Freeze before execute fails closed
        no_exec = freeze_b2(self.store_dir)
        self.assertFalse(no_exec["ok"])
        self.assertEqual(no_exec["errorType"], "B2StateError")

    def test_05_access_control_and_raw_text_candidate_blindness(self) -> None:
        self._run_and_seal_b1()

        # P3 missing READ:TEMPORARY_TARGET_TAGS grant
        denied = execute_b2(self.store_dir, {"grants": []})
        self.assertFalse(denied["ok"])
        self.assertEqual(denied["errorType"], "B2AccessDeniedError")

        # Raw posting or candidate material injected into B2 envelope blocked
        env_path = self.store_dir / "b1" / "sealed_a_envelope.json"
        env_data = strict_json_load_file(env_path)
        env_data["raw_posting"] = RAW_POSTING
        env_path.write_text(json.dumps(env_data, indent=2), encoding="utf-8")

        blind_fail = execute_b2(self.store_dir)
        self.assertFalse(blind_fail["ok"])
        self.assertEqual(blind_fail["errorType"], "B2ValidationError")

    def test_06_host_checks_c1_to_c5_and_tamper_blocks(self) -> None:
        self._run_and_seal_b1()

        # C3 admitted_target_text_sha256 mismatch
        c3_bad = execute_b2(self.store_dir, {"admitted_target_text_sha256": "0" * 64})
        self.assertFalse(c3_bad["ok"])
        self.assertEqual(c3_bad["errorType"], "B2ValidationError")

        # Tampered b1_result.json caught before B2 execute
        b1_res_path = self.store_dir / "b1" / "b1_result.json"
        b1_orig = strict_json_load_file(b1_res_path)
        b1_bad = json.loads(json.dumps(b1_orig))
        b1_bad["tags"][0]["requirement_label"] = "TAMPERED"
        b1_res_path.write_text(json.dumps(b1_bad, indent=2), encoding="utf-8")
        tampered_b1 = execute_b2(self.store_dir)
        self.assertFalse(tampered_b1["ok"])
        self.assertEqual(tampered_b1["errorType"], "B2IntegrityError")
        b1_res_path.write_text(json.dumps(b1_orig, indent=2), encoding="utf-8")

        # C4 positional mismatch and C5 invalid UTF-16 span directly on B2Host
        env = strict_json_load_file(self.store_dir / "b1" / "sealed_a_envelope.json")
        sha = env["original_content_sha256"]
        c4_bad = json.loads(json.dumps(b1_orig))
        c4_bad["tags"][0]["requirement_label"] = "Wrong Label"
        with self.assertRaises(B2ValidationError):
            B2Host().execute(env, "SEALED", c4_bad, sha)

        c5_bad = json.loads(json.dumps(b1_orig))
        c5_bad["tags"][0]["span_end"] = c5_bad["tags"][0]["span_end"] + 5
        with self.assertRaises(B2ValidationError):
            B2Host().execute(env, "SEALED", c5_bad, sha)

        # Tampered b2_result.json blocked at freeze_b2
        execute_b2(self.store_dir)
        b2_res_path = self.store_dir / "b2" / "b2_result.json"
        b2_data = strict_json_load_file(b2_res_path)
        b2_data["nodes"]["node.req.hard.01"]["label"] = "TAMPERED"
        b2_res_path.write_text(json.dumps(b2_data, indent=2), encoding="utf-8")
        fr_tamper = freeze_b2(self.store_dir)
        self.assertFalse(fr_tamper["ok"])
        self.assertEqual(fr_tamper["errorType"], "B2IntegrityError")

    def test_07_dispatch_requires_sealed_b2_and_explicit_branches_no_hardcoding(self) -> None:
        self._run_and_seal_b1()
        execute_b2(self.store_dir)

        # Unfrozen PASS tree cannot dispatch
        unfrozen = dispatch_b2(
            self.store_dir,
            {"branch_assignments": {"1.1": "ops", "1.2": "team"}, "person_json_addresses": ["2.1"]},
        )
        self.assertFalse(unfrozen["ok"])
        self.assertEqual(unfrozen["errorType"], "B2StateError")

        freeze_b2(self.store_dir)

        # Missing branch mapping for 1.2 holds dispatch (never defaults to "ops")
        missing_branch = dispatch_b2(
            self.store_dir,
            {"branch_assignments": {"1.1": "ops"}, "person_json_addresses": ["2.1"]},
        )
        self.assertFalse(missing_branch["ok"])
        self.assertEqual(missing_branch["status"], "HOLD")
        self.assertEqual(missing_branch["errorType"], "B2DispatchError")

        # Complete branch assignments + person_json split succeed
        ok_disp = dispatch_b2(
            self.store_dir,
            {
                "branch_assignments": {"1.1": "ops", "1.2": "team"},
                "person_json_addresses": ["2.1"],
                "corpus_url": "https://voyant.example/corpus/test",
            },
        )
        self.assertTrue(ok_disp["ok"])
        self.assertEqual(ok_disp["status"], "DISPATCH_PREPARED")
        self.assertEqual(len(ok_disp["dispatch"]["person_json_routes"]), 1)
        self.assertEqual(ok_disp["dispatch"]["person_json_routes"][0]["route"], "DIRECT_PERSON_JSON")
        self.assertEqual(len(ok_disp["dispatch"]["voyant_dispatches"]), 2)

    def test_08_resolve_frozen_address_rejects_cube_planes_and_unknown(self) -> None:
        self._run_and_seal_b1()
        execute_b2(self.store_dir)
        freeze_b2(self.store_dir)

        hit = resolve_b2_address(self.store_dir, {"address": "1.1"})
        self.assertTrue(hit["ok"])
        self.assertEqual(hit["node"]["node_id"], "node.req.hard.01")

        plane = resolve_b2_address(self.store_dir, {"address": "Plane 03"})
        self.assertFalse(plane["ok"])
        self.assertEqual(plane["errorType"], "B2ResolutionError")

        unk = resolve_b2_address(self.store_dir, {"address": "9.9"})
        self.assertFalse(unk["ok"])
        self.assertEqual(unk["errorType"], "B2ResolutionError")

    def test_09_manual_ingress_lineage_from_b1_flows_through_b2(self) -> None:
        manual_posting = (
            "Operations Manager — Northbridge Hospitality Group\n"
            "Manage daily operations, coordinate employee schedules, and maintain food safety."
        )
        manual_sha = utf8_sha256(manual_posting)
        manual_b1_payload = {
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
        self._run_and_seal_b1(manual_b1_payload)
        # Remove sidecar.json to prove B2 never reads raw_posting from b1/sidecar.json
        (self.store_dir / "b1" / "sidecar.json").unlink()

        ex = execute_b2(self.store_dir)
        self.assertTrue(ex["ok"])
        self.assertEqual(ex["status"], "PASS")
        self.assertFalse(ex["b3_ready"])

        fr = freeze_b2(self.store_dir)
        self.assertTrue(fr["ok"])
        self.assertEqual(fr["status"], "SEALED")
        self.assertTrue(fr["b3_ready"])
        self.assertEqual(fr["frozen_b2"]["run_id"], "RUN-MAN-001")
        self.assertEqual(fr["frozen_b2"]["receipt"]["hard_core_count"], 1)
        self.assertEqual(fr["frozen_b2"]["receipt"]["organizational_count"], 1)

        disp = dispatch_b2(
            self.store_dir,
            {
                "branch_assignments": {"1.1": "ops", "2.1": "safety"},
                "person_json_addresses": [],
                "corpus_url": "",
            },
        )
        self.assertTrue(disp["ok"])
        self.assertEqual(len(disp["dispatch"]["voyant_dispatches"]), 2)

    def test_10_cli_workflow_and_duplicate_json_key_rejected(self) -> None:
        self._run_and_seal_b1()
        runner = str(B_ROOT / "b2" / "b2_runner.py")

        st_proc = subprocess.run(
            [sys.executable, "-I", "-B", runner, "--action", "status", "--store-dir", str(self.store_dir)],
            capture_output=True, text=True, check=True,
        )
        st = json.loads(st_proc.stdout)
        self.assertTrue(st["ok"])
        self.assertEqual(st["chamber"], "B2")

        ex_proc = subprocess.run(
            [sys.executable, "-I", "-B", runner, "--action", "execute", "--store-dir", str(self.store_dir)],
            input="{}", capture_output=True, text=True, check=True,
        )
        self.assertEqual(json.loads(ex_proc.stdout)["status"], "PASS")

        fr_proc = subprocess.run(
            [sys.executable, "-I", "-B", runner, "--action", "freeze", "--store-dir", str(self.store_dir)],
            capture_output=True, text=True, check=True,
        )
        self.assertEqual(json.loads(fr_proc.stdout)["status"], "SEALED")

        dup_proc = subprocess.run(
            [sys.executable, "-I", "-B", runner, "--action", "dispatch", "--store-dir", str(self.store_dir)],
            input='{"branch_assignments": {"1.1": "a", "1.1": "b"}}',
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(dup_proc.returncode, 2)
        self.assertEqual(json.loads(dup_proc.stdout)["errorType"], "DuplicateKeyError")


if __name__ == "__main__":
    st = status_b2()
    print(f"Verified Python {st['runtime']['python_version']} ({st['runtime']['python_executable']})")
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(TestLegB2Pass2)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests_run": result.testsRun, "passed": result.wasSuccessful()}))
    if not result.wasSuccessful():
        sys.exit(1)
    print("ALL_B2_RUNNER_VERIFICATION_TESTS_PASSED")
