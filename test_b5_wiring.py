"""B5 wiring tests: PRISM synthesis plus static interface wiring."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.abspath(__file__))
RUNNER = os.path.join(ROOT, "Mara", "B", "b5", "b5_runner.py")


def canonical(payload):
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def run_runner(store, command, extra=None):
    args = [sys.executable, RUNNER, "--store-dir", store, "--command", command]
    if extra:
        args += extra
    out = subprocess.run(args, capture_output=True, text=True, check=True)
    return json.loads(out.stdout.strip().splitlines()[-1])


def write_json(path, payload):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle)


def sealed_b4_store(root, verdicts=None):
    if verdicts is None:
        verdicts = [
            {"node_id": "node-sql", "label": "Strong SQL and Python skills", "verdict": "verified", "evidence_id": "evidence-sql-01", "locator": "corpus/pg-014#L8-L11", "strength": "Strong"},
            {"node_id": "node-tableau", "label": "Tableau experience", "verdict": "verified_downgraded", "evidence_id": "evidence-tableau-01", "locator": "corpus/pg-021#L4-L9", "strength": "Moderate"},
            {"node_id": "node-unknown", "label": "Underwater basket weaving", "verdict": "checked_zero", "evidence_id": None, "locator": None, "strength": None, "reason": "checked zero"},
            {"node_id": "node-bad", "label": "Fabricated claim", "verdict": "rejected", "evidence_id": "evidence-sql-01", "locator": "corpus/pg-999#L1-L2", "strength": None, "reason": "locator mismatch"},
        ]
    result = {"chamber": "B4", "status": "PASS", "run_id": "RUN-T", "target_id": "TARGET-T", "verdicts": verdicts, "summary": {"totalNodes": len(verdicts)}}
    result["b4_result_sha256"] = canonical(result)
    write_json(os.path.join(root, "b4", "b4_result.json"), result)
    write_json(os.path.join(root, "b4", "b4_host_state.json"), {"state": "SEALED", "b5_ready": True, "b4_result_sha256": result["b4_result_sha256"]})
    write_json(os.path.join(root, "b4", "b4_freeze_receipt.json"), {"status": "SEALED", "b5_ready": True, "b4_result_sha256": result["b4_result_sha256"]})
    return root, result["b4_result_sha256"]


class B5RunnerTests(unittest.TestCase):
    def test_synthesis_only_verified_and_carries_rest(self):
        with tempfile.TemporaryDirectory() as tmp:
            store, _ = sealed_b4_store(tmp)
            result = run_runner(store, "execute")
            self.assertTrue(result["ok"])
            self.assertEqual(result["summary"]["synthesized"], 2)
            self.assertEqual(result["summary"]["checkedZero"], 1)
            self.assertEqual(result["summary"]["rejected"], 1)
            node_ids = [a["node_id"] for a in result["arguments"]]
            self.assertEqual(node_ids, ["node-sql", "node-tableau"])
            self.assertNotIn("node-bad", node_ids)
            self.assertEqual(result["arguments"][0]["rank"], 1)
            self.assertEqual(result["arguments"][0]["confidence"], "High")
            self.assertEqual(result["checked_zero"][0]["node_id"], "node-unknown")
            self.assertEqual(result["rejected"][0]["node_id"], "node-bad")
            self.assertFalse(result["c_ready"])
            self.assertEqual(result["handoff"]["for_leg"], "C")

    def test_freeze_seals_c_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            store, _ = sealed_b4_store(tmp)
            run_runner(store, "execute")
            frozen = run_runner(store, "freeze")
            self.assertEqual(frozen["status"], "SEALED")
            self.assertTrue(frozen["c_ready"])

    def test_tampered_b4_file_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            store, _ = sealed_b4_store(tmp)
            path = os.path.join(store, "b4", "b4_result.json")
            data = json.load(open(path))
            data["verdicts"][3]["verdict"] = "verified"
            write_json(path, data)
            result = run_runner(store, "execute")
            self.assertFalse(result["ok"])
            self.assertFalse(result["c_ready"])

    def test_missing_and_freeze_before_execute_fail_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertFalse(run_runner(os.path.join(tmp, "nope"), "execute")["ok"])
            self.assertFalse(run_runner(tmp, "freeze")["ok"])

    def test_no_verified_arguments_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            verdicts = [{"node_id": "n1", "label": "Unknown", "verdict": "checked_zero", "evidence_id": None, "locator": None, "strength": None}]
            store, _ = sealed_b4_store(tmp, verdicts)
            result = run_runner(store, "execute")
            self.assertFalse(result["ok"])
            self.assertEqual(result["summary"]["synthesized"], 0)


class B5WiringTests(unittest.TestCase):
    def read(self, rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as handle:
            return handle.read()

    def test_server_routes_exist(self):
        server = self.read("server.ts")
        for route in ("status", "execute", "freeze"):
            self.assertIn("/api/chambers/b5/" + route, server)

    def test_adapter_registry_panel_wired(self):
        self.assertIn("/api/chambers/b5/freeze", self.read("src/modules/b5ModuleAdapter.ts"))
        self.assertIn("c_ready", self.read("src/modules/b5ModuleAdapter.ts"))
        self.assertIn("B5: b5ModuleAdapter", self.read("src/engine/moduleRegistry.ts"))
        panel = self.read("src/components/chamberViews/B5PrismSynthesisPanel.tsx")
        self.assertIn("/api/chambers/b5/execute", panel)
        self.assertIn("C leg handoff", panel)
        self.assertIn("B5PrismSynthesisPanel", self.read("src/components/chamberViews/MaraViews.tsx"))


if __name__ == "__main__":
    unittest.main()
