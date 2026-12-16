"""B3 wiring tests: runner behavior plus static interface wiring."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.abspath(__file__))
RUNNER = os.path.join(ROOT, "Mara", "B", "b3", "b3_runner.py")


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


def sealed_b2_store(root):
    frozen = "f" * 64
    nodes = {
        "node-sql": {"label": "Strong SQL and Python skills", "frozen_tree_sha256": frozen},
        "node-unknown": {"label": "Underwater basket weaving", "frozen_tree_sha256": frozen},
    }
    write_json(os.path.join(root, "b2", "b2_result.json"), {"nodes": nodes})
    write_json(os.path.join(root, "b2", "b2_host_state.json"), {"state": "SEALED", "b3_ready": True, "run_id": "RUN-T", "target_id": "TARGET-T", "b2_result_sha256": "a" * 64, "frozen_tree_sha256": frozen})
    write_json(os.path.join(root, "b2", "b2_freeze_receipt.json"), {"state": "SEALED", "b3_ready": True, "frozen_tree_sha256": frozen})
    return root


class B3RunnerTests(unittest.TestCase):
    def test_execute_binds_and_marks_checked_zero(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = sealed_b2_store(tmp)
            result = run_runner(store, "execute")
            self.assertTrue(result["ok"])
            self.assertEqual(result["status"], "PASS")
            self.assertFalse(result["b4_ready"])
            self.assertEqual(result["summary"]["bound"], 1)
            self.assertEqual(result["summary"]["checkedZero"], 1)
            self.assertEqual(result["summary"]["unbound"], 0)
            dispositions = {b["node_id"]: b["disposition"] for b in result["bindings"]}
            self.assertEqual(dispositions["node-sql"], "bound")
            self.assertEqual(dispositions["node-unknown"], "checked_zero")

    def test_freeze_seals_and_marks_b4_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = sealed_b2_store(tmp)
            run_runner(store, "execute")
            frozen = run_runner(store, "freeze")
            self.assertTrue(frozen["ok"])
            self.assertEqual(frozen["status"], "SEALED")
            self.assertTrue(frozen["b4_ready"])
            status = run_runner(store, "status")
            self.assertEqual(status["status"], "SEALED")
            self.assertTrue(status["b4_ready"])

    def test_missing_b2_input_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = run_runner(os.path.join(tmp, "nope"), "execute")
            self.assertFalse(result["ok"])
            self.assertEqual(result["status"], "FAIL")
            self.assertFalse(result["b4_ready"])

    def test_tampered_expected_hash_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = sealed_b2_store(tmp)
            result = run_runner(store, "execute", ["--b2-result-sha256", "0" * 64])
            self.assertFalse(result["ok"])
            self.assertEqual(result["status"], "FAIL")

    def test_freeze_before_execute_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = run_runner(tmp, "freeze")
            self.assertFalse(result["ok"])
            self.assertFalse(result["b4_ready"])


class B3WiringTests(unittest.TestCase):
    def read(self, rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as handle:
            return handle.read()

    def test_server_routes_exist(self):
        server = self.read("server.ts")
        self.assertIn("/api/chambers/b3/status", server)
        self.assertIn("/api/chambers/b3/execute", server)
        self.assertIn("/api/chambers/b3/freeze", server)

    def test_adapter_and_registry_wired(self):
        adapter = self.read("src/modules/b3ModuleAdapter.ts")
        self.assertIn("/api/chambers/b3/freeze", adapter)
        self.assertIn("b4_ready", adapter)
        registry = self.read("src/engine/moduleRegistry.ts")
        self.assertIn("B3: b3ModuleAdapter", registry)

    def test_panel_wired_and_b4_placeholder(self):
        panel = self.read("src/components/chamberViews/B3BindEvidencePanel.tsx")
        self.assertIn("/api/chambers/b3/execute", panel)
        self.assertIn("B4 is not connected", panel)
        views = self.read("src/components/chamberViews/MaraViews.tsx")
        self.assertIn("B3BindEvidencePanel", views)


if __name__ == "__main__":
    unittest.main()
