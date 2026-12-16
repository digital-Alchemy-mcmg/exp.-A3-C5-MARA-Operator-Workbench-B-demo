"""B5 chamber runner: PRISM synthesis.

Synthesizes only B4 verified bindings into a ranked PRISM argument
dossier (at most five arguments). Checked-zero and rejected bindings are
carried explicitly and never enter synthesis as verified evidence.
Freeze seals the handoff package for the C leg with c_ready true.
"""
import argparse
import hashlib
import json
import os
import sys


def canonical_sha256(payload):
    text = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def read_json(path):
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


def write_json(path, payload):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2, sort_keys=True)
        handle.write(chr(10))


def fail(message):
    print(json.dumps({"ok": False, "status": "FAIL", "sealed": False, "c_ready": False, "message": message}))
    return 0


def load_sealed_b4(store_dir, expected_b4_result_sha256):
    b4_dir = os.path.join(store_dir, "b4")
    paths = {name: os.path.join(b4_dir, name) for name in ("b4_result.json", "b4_host_state.json", "b4_freeze_receipt.json")}
    for name, path in paths.items():
        if not os.path.isfile(path):
            raise ValueError("Missing sealed B4 artifact: " + name)
    result = read_json(paths["b4_result.json"])
    host = read_json(paths["b4_host_state.json"])
    receipt = read_json(paths["b4_freeze_receipt.json"])
    if host.get("state") != "SEALED" or host.get("b5_ready") is not True:
        raise ValueError("B4 host state is not SEALED with b5_ready true")
    if receipt.get("status") != "SEALED" or receipt.get("b5_ready") is not True:
        raise ValueError("B4 freeze receipt is not SEALED with b5_ready true")
    claimed = result.get("b4_result_sha256")
    check = dict(result)
    check.pop("b4_result_sha256", None)
    if not claimed or canonical_sha256(check) != claimed:
        raise ValueError("B4 result hash mismatch; verdicts may have been tampered with")
    if host.get("b4_result_sha256") != claimed or receipt.get("b4_result_sha256") != claimed:
        raise ValueError("B4 result hash mismatch between result, host state, and freeze receipt")
    if expected_b4_result_sha256 and expected_b4_result_sha256 != claimed:
        raise ValueError("B4 result hash does not match the expected sealed hash")
    verdicts = result.get("verdicts")
    if not isinstance(verdicts, list) or not verdicts:
        raise ValueError("Sealed B4 result has no verdicts")
    return result, host, receipt


def synthesize(verdicts):
    verified = [v for v in verdicts if v.get("verdict") in ("verified", "verified_downgraded")]
    checked_zero = [v for v in verdicts if v.get("verdict") == "checked_zero"]
    rejected = [v for v in verdicts if v.get("verdict") not in ("verified", "verified_downgraded", "checked_zero")]
    ranked = sorted(verified, key=lambda v: (0 if v.get("strength") == "Strong" else 1, str(v.get("node_id"))))[:5]
    arguments = []
    for index, verdict in enumerate(ranked, start=1):
        confidence = "High" if verdict.get("strength") == "Strong" and verdict.get("verdict") == "verified" else "Medium"
        synthesis = "Verified evidence at " + str(verdict.get("locator")) + " supports: " + str(verdict.get("label"))
        arguments.append({"rank": index, "node_id": verdict.get("node_id"), "label": verdict.get("label"), "evidence_id": verdict.get("evidence_id"), "locator": verdict.get("locator"), "strength": verdict.get("strength"), "verdict": verdict.get("verdict"), "confidence": confidence, "synthesis": synthesis})
    carried_checked_zero = [{"node_id": v.get("node_id"), "label": v.get("label"), "disposition": "checked_zero", "reason": v.get("reason")} for v in checked_zero]
    carried_rejected = [{"node_id": v.get("node_id"), "label": v.get("label"), "disposition": "rejected", "reason": v.get("reason")} for v in rejected]
    return arguments, carried_checked_zero, carried_rejected


def summarize(verdicts, arguments, checked_zero, rejected):
    total = len(verdicts)
    verified = sum(1 for v in verdicts if v.get("verdict") == "verified")
    downgraded = sum(1 for v in verdicts if v.get("verdict") == "verified_downgraded")
    weight = sum(1.0 if a["confidence"] == "High" else 0.6 for a in arguments)
    coverage = round(len(arguments) / total, 4) if total else 0
    confidence = round(weight / total, 4) if total else 0
    return {"total": total, "totalNodes": total, "synthesized": len(arguments), "verified": verified, "downgraded": downgraded, "checkedZero": len(checked_zero), "checked_zero": len(checked_zero), "rejected": len(rejected), "unbound": len(rejected), "coverage": coverage, "bindingCoverage": coverage, "confidence": confidence, "confidenceScore": confidence}


def execute(store_dir, expected_b4_result_sha256):
    result, host, receipt = load_sealed_b4(store_dir, expected_b4_result_sha256)
    arguments, checked_zero, rejected = synthesize(result["verdicts"])
    summary = summarize(result["verdicts"], arguments, checked_zero, rejected)
    status = "PASS" if arguments else "FAIL"
    package = {"for_leg": "C", "c_ready": False, "arguments": arguments, "checked_zero": checked_zero, "rejected": rejected, "summary": summary}
    package["package_sha256"] = canonical_sha256(package)
    payload = {"chamber": "B5", "status": status, "run_id": result.get("run_id"), "target_id": result.get("target_id"), "b4_result_sha256": result.get("b4_result_sha256"), "corpus": "synthetic-placeholder", "arguments": arguments, "checked_zero": checked_zero, "rejected": rejected, "summary": summary, "handoff": package}
    payload["b5_result_sha256"] = canonical_sha256(payload)
    b5_dir = os.path.join(store_dir, "b5")
    write_json(os.path.join(b5_dir, "b5_result.json"), payload)
    write_json(os.path.join(b5_dir, "b5_host_state.json"), {"state": status, "c_ready": False, "b5_result_sha256": payload["b5_result_sha256"], "b4_result_sha256": payload["b4_result_sha256"], "summary": summary})
    print(json.dumps({"ok": status == "PASS", "status": status, "sealed": False, "c_ready": False, "run_id": payload["run_id"], "target_id": payload["target_id"], "b4_result_sha256": payload["b4_result_sha256"], "b5_result_sha256": payload["b5_result_sha256"], "arguments": arguments, "checked_zero": checked_zero, "rejected": rejected, "summary": summary, "handoff": package}))
    return 0


def freeze(store_dir):
    b5_dir = os.path.join(store_dir, "b5")
    result_path = os.path.join(b5_dir, "b5_result.json")
    host_path = os.path.join(b5_dir, "b5_host_state.json")
    if not os.path.isfile(result_path) or not os.path.isfile(host_path):
        return fail("Cannot freeze B5 before a successful execute")
    result = read_json(result_path)
    host = read_json(host_path)
    if host.get("state") == "SEALED" and host.get("c_ready") is True:
        receipt = read_json(os.path.join(b5_dir, "b5_freeze_receipt.json"))
        print(json.dumps({"ok": True, "status": "SEALED", "sealed": True, "c_ready": True, "b5_result_sha256": receipt.get("b5_result_sha256"), "summary": result.get("summary")}))
        return 0
    if host.get("state") != "PASS" or result.get("status") != "PASS":
        return fail("Cannot freeze B5 from state " + str(host.get("state")) + "; must be PASS")
    check = dict(result)
    claimed = check.pop("b5_result_sha256", None)
    if claimed != host.get("b5_result_sha256") or canonical_sha256(check) != claimed:
        return fail("B5 result hash mismatch; refusing to freeze tampered synthesis")
    receipt = {"chamber": "B5", "status": "SEALED", "c_ready": True, "for_leg": "C", "run_id": result.get("run_id"), "target_id": result.get("target_id"), "b4_result_sha256": result.get("b4_result_sha256"), "b5_result_sha256": claimed, "summary": result.get("summary")}
    write_json(os.path.join(b5_dir, "b5_freeze_receipt.json"), receipt)
    host.update({"state": "SEALED", "c_ready": True})
    write_json(host_path, host)
    print(json.dumps({"ok": True, "status": "SEALED", "sealed": True, "c_ready": True, "run_id": receipt["run_id"], "target_id": receipt["target_id"], "b5_result_sha256": claimed, "summary": receipt["summary"]}))
    return 0


def status(store_dir):
    b5_dir = os.path.join(store_dir, "b5")
    host_path = os.path.join(b5_dir, "b5_host_state.json")
    if not os.path.isfile(host_path):
        print(json.dumps({"ok": True, "status": "READY", "state": "READY", "sealed": False, "c_ready": False}))
        return 0
    host = read_json(host_path)
    result_path = os.path.join(b5_dir, "b5_result.json")
    result = read_json(result_path) if os.path.isfile(result_path) else {}
    print(json.dumps({"ok": True, "status": host.get("state"), "state": host.get("state"), "sealed": host.get("state") == "SEALED", "c_ready": host.get("c_ready") is True, "b5_result_sha256": host.get("b5_result_sha256"), "arguments": result.get("arguments", []), "checked_zero": result.get("checked_zero", []), "rejected": result.get("rejected", []), "summary": host.get("summary")}))
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="B5 PRISM synthesis runner")
    parser.add_argument("--store-dir", required=True)
    parser.add_argument("--command", choices=["execute", "freeze", "status"], required=True)
    parser.add_argument("--b4-result-sha256", default=None)
    args = parser.parse_args(argv)
    try:
        if args.command == "execute":
            return execute(args.store_dir, args.b4_result_sha256)
        if args.command == "freeze":
            return freeze(args.store_dir)
        return status(args.store_dir)
    except Exception as exc:
        return fail(str(exc))


if __name__ == "__main__":
    sys.exit(main())
