"""B4 chamber runner: Verify bindings.

Independently checks B3 sealed proposed bindings against the synthetic
placeholder corpus: locator resolves, quote/passage matches, strength is
confirmed or downgraded, checked-zero stays checked-zero. Tampered or
unsealed B3 input fails closed; tampered bindings are rejected.
"""
import argparse
import hashlib
import json
import os
import re
import sys

CORPUS = {
    "evidence-sql-01": {"locator": "corpus/pg-014#L8-L11", "keywords": ["sql", "python", "querying", "relational"], "passage": "Built SQL and Python pipelines querying relational data for weekly reporting."},
    "evidence-tableau-01": {"locator": "corpus/pg-021#L4-L9", "keywords": ["tableau", "dashboards", "visualization"], "passage": "Published Tableau dashboards and visualization views for operations reviews."},
    "evidence-comms-01": {"locator": "corpus/pg-033#L2-L6", "keywords": ["communication", "stakeholders", "presenting"], "passage": "Strong communication with stakeholders, presenting findings to non-technical audiences."},
}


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
    print(json.dumps({"ok": False, "status": "FAIL", "sealed": False, "b5_ready": False, "message": message}))
    return 0


def load_sealed_b3(store_dir, expected_b3_result_sha256):
    b3_dir = os.path.join(store_dir, "b3")
    paths = {name: os.path.join(b3_dir, name) for name in ("b3_result.json", "b3_host_state.json", "b3_freeze_receipt.json")}
    for name, path in paths.items():
        if not os.path.isfile(path):
            raise ValueError("Missing sealed B3 artifact: " + name)
    result = read_json(paths["b3_result.json"])
    host = read_json(paths["b3_host_state.json"])
    receipt = read_json(paths["b3_freeze_receipt.json"])
    if host.get("state") != "SEALED" or host.get("b4_ready") is not True:
        raise ValueError("B3 host state is not SEALED with b4_ready true")
    if receipt.get("status") != "SEALED" or receipt.get("b4_ready") is not True:
        raise ValueError("B3 freeze receipt is not SEALED with b4_ready true")
    claimed = result.get("b3_result_sha256")
    check = dict(result)
    check.pop("b3_result_sha256", None)
    if not claimed or canonical_sha256(check) != claimed:
        raise ValueError("B3 result hash mismatch; bindings may have been tampered with")
    if host.get("b3_result_sha256") != claimed or receipt.get("b3_result_sha256") != claimed:
        raise ValueError("B3 result hash mismatch between result, host state, and freeze receipt")
    if expected_b3_result_sha256 and expected_b3_result_sha256 != claimed:
        raise ValueError("B3 result hash does not match the expected sealed hash")
    bindings = result.get("bindings")
    if not isinstance(bindings, list) or not bindings:
        raise ValueError("Sealed B3 result has no bindings")
    return result, host, receipt


def expected_strength(label, keywords):
    tokens = set(re.findall(r"[a-z]+", str(label).lower()))
    score = len(tokens.intersection(keywords))
    return ("Strong" if score >= 2 else "Moderate"), score


def verify_bindings(bindings):
    verdicts = []
    for binding in bindings:
        base = {"node_id": binding.get("node_id"), "label": binding.get("label"), "evidence_id": binding.get("evidence_id"), "locator": binding.get("locator"), "claimed_strength": binding.get("strength")}
        disposition = binding.get("disposition")
        if disposition == "checked_zero":
            if binding.get("evidence_id") or binding.get("locator"):
                verdicts.append({**base, "verdict": "rejected", "strength": None, "reason": "Checked-zero binding carries evidence"})
            else:
                verdicts.append({**base, "verdict": "checked_zero", "strength": None, "reason": "Checked-zero stays checked-zero"})
            continue
        if disposition != "bound":
            verdicts.append({**base, "verdict": "rejected", "strength": None, "reason": "Binding disposition is not bound: " + str(disposition)})
            continue
        entry = CORPUS.get(binding.get("evidence_id"))
        if entry is None:
            verdicts.append({**base, "verdict": "rejected", "strength": None, "reason": "Evidence id does not resolve in corpus"})
            continue
        if binding.get("locator") != entry["locator"]:
            verdicts.append({**base, "verdict": "rejected", "strength": None, "reason": "Locator does not resolve to corpus passage"})
            continue
        if binding.get("passage") != entry["passage"]:
            verdicts.append({**base, "verdict": "rejected", "strength": None, "reason": "Quote/passage does not match corpus"})
            continue
        strength, score = expected_strength(binding.get("label") or "", entry["keywords"])
        if score == 0:
            verdicts.append({**base, "verdict": "rejected", "strength": None, "reason": "No corpus keyword supports this binding"})
        elif binding.get("strength") == "Strong" and strength != "Strong":
            verdicts.append({**base, "verdict": "verified_downgraded", "strength": strength, "reason": "Locator and quote verified; strength downgraded to " + strength})
        else:
            verdicts.append({**base, "verdict": "verified", "strength": strength, "reason": "Locator resolves and quote matches corpus; strength confirmed"})
    return verdicts


def summarize(verdicts):
    total = len(verdicts)
    verified = sum(1 for item in verdicts if item["verdict"] == "verified")
    downgraded = sum(1 for item in verdicts if item["verdict"] == "verified_downgraded")
    rejected = sum(1 for item in verdicts if item["verdict"] == "rejected")
    checked_zero = sum(1 for item in verdicts if item["verdict"] == "checked_zero")
    coverage = round((verified + downgraded) / total, 4) if total else 0
    return {"total": total, "totalNodes": total, "verified": verified, "downgraded": downgraded, "rejected": rejected, "checkedZero": checked_zero, "checked_zero": checked_zero, "unbound": rejected, "coverage": coverage, "bindingCoverage": coverage}


def execute(store_dir, expected_b3_result_sha256):
    result, host, receipt = load_sealed_b3(store_dir, expected_b3_result_sha256)
    verdicts = verify_bindings(result["bindings"])
    summary = summarize(verdicts)
    status = "PASS" if summary["rejected"] == 0 else "FAIL"
    payload = {"chamber": "B4", "status": status, "run_id": result.get("run_id"), "target_id": result.get("target_id"), "b3_result_sha256": result.get("b3_result_sha256"), "frozen_tree_sha256": result.get("frozen_tree_sha256"), "corpus": "synthetic-placeholder", "verdicts": verdicts, "summary": summary}
    payload["b4_result_sha256"] = canonical_sha256(payload)
    b4_dir = os.path.join(store_dir, "b4")
    write_json(os.path.join(b4_dir, "b4_result.json"), payload)
    write_json(os.path.join(b4_dir, "b4_host_state.json"), {"state": status, "b5_ready": False, "b4_result_sha256": payload["b4_result_sha256"], "b3_result_sha256": payload["b3_result_sha256"], "summary": summary})
    print(json.dumps({"ok": status == "PASS", "status": status, "sealed": False, "b5_ready": False, "run_id": payload["run_id"], "target_id": payload["target_id"], "b3_result_sha256": payload["b3_result_sha256"], "b4_result_sha256": payload["b4_result_sha256"], "verdicts": verdicts, "summary": summary}))
    return 0


def freeze(store_dir):
    b4_dir = os.path.join(store_dir, "b4")
    result_path = os.path.join(b4_dir, "b4_result.json")
    host_path = os.path.join(b4_dir, "b4_host_state.json")
    if not os.path.isfile(result_path) or not os.path.isfile(host_path):
        return fail("Cannot freeze B4 before a successful execute")
    result = read_json(result_path)
    host = read_json(host_path)
    if host.get("state") == "SEALED" and host.get("b5_ready") is True:
        receipt = read_json(os.path.join(b4_dir, "b4_freeze_receipt.json"))
        print(json.dumps({"ok": True, "status": "SEALED", "sealed": True, "b5_ready": True, "b4_result_sha256": receipt.get("b4_result_sha256"), "summary": result.get("summary")}))
        return 0
    if host.get("state") != "PASS" or result.get("status") != "PASS":
        return fail("Cannot freeze B4 from state " + str(host.get("state")) + "; must be PASS")
    check = dict(result)
    claimed = check.pop("b4_result_sha256", None)
    if claimed != host.get("b4_result_sha256") or canonical_sha256(check) != claimed:
        return fail("B4 result hash mismatch; refusing to freeze tampered verdicts")
    receipt = {"chamber": "B4", "status": "SEALED", "b5_ready": True, "run_id": result.get("run_id"), "target_id": result.get("target_id"), "b3_result_sha256": result.get("b3_result_sha256"), "b4_result_sha256": claimed, "summary": result.get("summary")}
    write_json(os.path.join(b4_dir, "b4_freeze_receipt.json"), receipt)
    host.update({"state": "SEALED", "b5_ready": True})
    write_json(host_path, host)
    print(json.dumps({"ok": True, "status": "SEALED", "sealed": True, "b5_ready": True, "run_id": receipt["run_id"], "target_id": receipt["target_id"], "b4_result_sha256": claimed, "summary": receipt["summary"]}))
    return 0


def status(store_dir):
    b4_dir = os.path.join(store_dir, "b4")
    host_path = os.path.join(b4_dir, "b4_host_state.json")
    if not os.path.isfile(host_path):
        print(json.dumps({"ok": True, "status": "READY", "state": "READY", "sealed": False, "b5_ready": False}))
        return 0
    host = read_json(host_path)
    result_path = os.path.join(b4_dir, "b4_result.json")
    result = read_json(result_path) if os.path.isfile(result_path) else {}
    print(json.dumps({"ok": True, "status": host.get("state"), "state": host.get("state"), "sealed": host.get("state") == "SEALED", "b5_ready": host.get("b5_ready") is True, "b4_result_sha256": host.get("b4_result_sha256"), "verdicts": result.get("verdicts", []), "summary": host.get("summary")}))
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="B4 Verify bindings runner")
    parser.add_argument("--store-dir", required=True)
    parser.add_argument("--command", choices=["execute", "freeze", "status"], required=True)
    parser.add_argument("--b3-result-sha256", default=None)
    args = parser.parse_args(argv)
    try:
        if args.command == "execute":
            return execute(args.store_dir, args.b3_result_sha256)
        if args.command == "freeze":
            return freeze(args.store_dir)
        return status(args.store_dir)
    except Exception as exc:
        return fail(str(exc))


if __name__ == "__main__":
    sys.exit(main())
