"""B4 wiring tests: runner verification plus static interface wiring."""
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.abspath(__file__))
RUNNER = os.path.join(ROOT, "Mara", "B", "b4", "b4_runner.py")
SPEC = importlib.util.spec_from_file_location("b4_runner", RUNNER)
B4 = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(B4)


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


def sealed_b3_store(root, bindings=None):
    if bindings is None:
        bindings = [
            {"node_id": "node-sql", "label": "Strong SQL and Python skills", "disposition": "bound", "evidence_id": "evidence-sql-01", "locator": "corpus/pg-014#L8-L11", "strength": "Strong", "passage": B4.CORPUS["evidence-sql-01"]["passage"]},
            {"node_id": "node-unknown", "label": "Underwater basket weaving", "disposition": "checked_zero", "evidence_id": None, "locator": None, "strength": None, "passage": None},
        ]
    result = {"chamber": "B3", "status": "PASS", "run_id": "RUN-T", "target_id": "TARGET-T", "bindings": bindings, "summary": {"totalNodes": len(bindings)}}
    result["b3_result_sha256"] = canonical(result)
    write_json(os.path.join(root, "b3", "b3_result.json"), result)
    write_json(os.path.join(root, "b3", "b3_host_state.json"), {"state": "SEALED", "b4_ready": True, "b3_result_sha256": result["b3_result_sha256"]})
    write_json(os.path.join(root, "b3", "b3_freeze_receipt.json"), {"status": "SEALED", "b4_ready": True, "b3_result_sha256": result["b3_result_sha256"]})
    return root, result["b3_result_sha256"]


class B4RunnerTests(unittest.TestCase):
    def test_execute_verifies_and_keeps_checked_zero(self):
        with tempfile.TemporaryDirectory() as tmp:
            store, _ = sealed_b3_store(tmp)
            result = run_runner(store, "execute")
            self.assertTrue(result["ok"])
            self.assertEqual(result["summary"]["verified"], 1)
            self.assertEqual(result["summary"]["checkedZero"], 1)
            self.assertEqual(result["summary"]["rejected"], 0)
            verdicts = {v["node_id"]: v["verdict"] for v in result["verdicts"]}
            self.assertEqual(verdicts["node-sql"], "verified")
            self.assertEqual(verdicts["node-unknown"], "checked_zero")

    def test_freeze_seals_b5_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            store, _ = sealed_b3_store(tmp)
            run_runner(store, "execute")
            frozen = run_runner(store, "freeze")
            self.assertEqual(frozen["status"], "SEALED")
            self.assertTrue(frozen["b5_ready"])

    def test_tampered_locator_rejected(self):
        binding = {"node_id": "n1", "label": "Strong SQL and Python skills", "disposition": "bound", "evidence_id": "evidence-sql-01", "locator": "corpus/pg-999#L1-L2", "strength": "Strong", "passage": B4.CORPUS["evidence-sql-01"]["passage"]}
        verdict = B4.verify_bindings([binding])[0]
        self.assertEqual(verdict["verdict"], "rejected")

    def test_tampered_quote_rejected(self):
        binding = {"node_id": "n1", "label": "Strong SQL and Python skills", "disposition": "bound", "evidence_id": "evidence-sql-01", "locator": "corpus/pg-014#L8-L11", "strength": "Strong", "passage": "Fabricated quote."}
        verdict = B4.verify_bindings([binding])[0]
        self.assertEqual(verdict["verdict"], "rejected")

    def test_strength_downgraded(self):
        binding = {"node_id": "n1", "label": "Tableau experience", "disposition": "bound", "evidence_id": "evidence-tableau-01", "locator": "corpus/pg-021#L4-L9", "strength": "Strong", "passage": B4.CORPUS["evidence-tableau-01"]["passage"]}
        verdict = B4.verify_bindings([binding])[0]
        self.assertEqual(verdict["verdict"], "verified_downgraded")
        self.assertEqual(verdict["strength"], "Moderate")

    def test_tampered_b3_file_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            store, _ = sealed_b3_store(tmp)
            path = os.path.join(store, "b3", "b3_result.json")
            data = json.load(open(path))
            data["bindings"][0]["locator"] = "corpus/pg-999#L1-L2"
            write_json(path, data)
            result = run_runner(store, "execute")
            self.assertFalse(result["ok"])
            self.assertEqual(result["status"], "FAIL")
            self.assertFalse(result["b5_ready"])

    def test_missing_b3_and_freeze_before_execute_fail_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertFalse(run_runner(os.path.join(tmp, "nope"), "execute")["ok"])
            self.assertFalse(run_runner(tmp, "freeze")["ok"])


class B4WiringTests(unittest.TestCase):
    def read(self, rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as handle:
            return handle.read()

    def test_server_routes_exist(self):
        server = self.read("server.ts")
        for route in ("status", "execute", "freeze"):
            self.assertIn("/api/chambers/b4/" + route, server)

    def test_adapter_registry_panel_wired(self):
        self.assertIn("/api/chambers/b4/freeze", self.read("src/modules/b4ModuleAdapter.ts"))
        self.assertIn("B4: b4ModuleAdapter", self.read("src/engine/moduleRegistry.ts"))
        panel = self.read("src/components/chamberViews/B4VerifyBindingsPanel.tsx")
        self.assertIn("/api/chambers/b4/execute", panel)
        self.assertIn("B5 is not connected", panel)
        self.assertIn("B4VerifyBindingsPanel", self.read("src/components/chamberViews/MaraViews.tsx"))


if __name__ == "__main__":
    unittest.main()
