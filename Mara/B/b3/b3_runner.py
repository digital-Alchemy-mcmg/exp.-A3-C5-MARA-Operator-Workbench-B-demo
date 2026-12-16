"""B3 chamber runner: Bind evidence.

Consumes the sealed B2 dispatch tree in a b_store directory and proposes
evidence bindings from a synthetic placeholder corpus (not live Voyant).
Unsupported nodes are marked checked-zero; malformed nodes are unbound.
Fails closed when the B2 input is missing, unsealed, or inconsistent.
"""
import argparse
import hashlib
import json
import os
import re
import sys

CORPUS = [
    {
        "evidence_id": "evidence-sql-01",
        "locator": "corpus/pg-014#L8-L11",
        "source": "synthetic-corpus",
        "keywords": ["sql", "python", "querying", "relational"],
        "passage": "Built SQL and Python pipelines querying relational data for weekly reporting.",
    },
    {
        "evidence_id": "evidence-tableau-01",
        "locator": "corpus/pg-021#L4-L9",
        "source": "synthetic-corpus",
        "keywords": ["tableau", "dashboards", "visualization"],
        "passage": "Published Tableau dashboards and visualization views for operations reviews.",
    },
    {
        "evidence_id": "evidence-comms-01",
        "locator": "corpus/pg-033#L2-L6",
        "source": "synthetic-corpus",
        "keywords": ["communication", "stakeholders", "presenting"],
        "passage": "Strong communication with stakeholders, presenting findings to non-technical audiences.",
    },
]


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
    print(json.dumps({"ok": False, "status": "FAIL", "b4_ready": False, "message": message}))
    return 0


def load_sealed_b2(store_dir, expected_b2_result_sha256):
    b2_dir = os.path.join(store_dir, "b2")
    paths = {name: os.path.join(b2_dir, name) for name in ("b2_result.json", "b2_host_state.json", "b2_freeze_receipt.json")}
    for name, path in paths.items():
        if not os.path.isfile(path):
            raise ValueError("Missing sealed B2 artifact: " + name)
    result = read_json(paths["b2_result.json"])
    host = read_json(paths["b2_host_state.json"])
    receipt = read_json(paths["b2_freeze_receipt.json"])
    if host.get("state") != "SEALED" or host.get("b3_ready") is not True:
        raise ValueError("B2 host state is not SEALED with b3_ready true")
    if receipt.get("state") != "SEALED" or receipt.get("b3_ready") is not True:
        raise ValueError("B2 freeze receipt is not SEALED with b3_ready true")
    frozen = receipt.get("frozen_tree_sha256")
    if not frozen or host.get("frozen_tree_sha256") != frozen:
        raise ValueError("B2 frozen tree hash mismatch between host state and freeze receipt")
    if not host.get("b2_result_sha256"):
        raise ValueError("B2 host state has no result hash")
    if expected_b2_result_sha256 and expected_b2_result_sha256 != host.get("b2_result_sha256"):
        raise ValueError("B2 result hash does not match the expected sealed hash")
    nodes = result.get("nodes")
    if not isinstance(nodes, dict) or not nodes:
        raise ValueError("Sealed B2 tree has no nodes")
    for node_id, node in nodes.items():
        if not isinstance(node, dict):
            raise ValueError("Sealed B2 node is malformed: " + str(node_id))
        node_frozen = node.get("frozen_tree_sha256")
        if node_frozen and node_frozen != frozen:
            raise ValueError("Sealed B2 node frozen tree hash mismatch: " + str(node_id))
    return result, host, receipt


def bind_nodes(nodes):
    bindings = []
    for node_id in sorted(nodes):
        node = nodes[node_id]
        label = node.get("label") or node.get("requirement_label") or ""
        if not str(label).strip():
            bindings.append({"node_id": node_id, "label": label, "disposition": "unbound", "evidence_id": None, "locator": None, "source": None, "strength": None, "passage": None, "reason": "Node has no label to bind against the corpus"})
            continue
        tokens = set(re.findall(r"[a-z]+", str(label).lower()))
        best = None
        best_score = 0
        for entry in CORPUS:
            score = len(tokens.intersection(entry["keywords"]))
            if score > best_score:
                best = entry
                best_score = score
        if best is None:
            bindings.append({"node_id": node_id, "label": label, "disposition": "checked_zero", "evidence_id": None, "locator": None, "source": None, "strength": None, "passage": None, "reason": "No synthetic corpus passage supports this node; marked checked-zero"})
        else:
            bindings.append({"node_id": node_id, "label": label, "disposition": "bound", "evidence_id": best["evidence_id"], "locator": best["locator"], "source": best["source"], "strength": "Strong" if best_score >= 2 else "Moderate", "passage": best["passage"], "reason": "Matched " + str(best_score) + " corpus keyword(s)"})
    return bindings


def summarize(bindings):
    total = len(bindings)
    bound = sum(1 for item in bindings if item["disposition"] == "bound")
    checked_zero = sum(1 for item in bindings if item["disposition"] == "checked_zero")
    unbound = sum(1 for item in bindings if item["disposition"] == "unbound")
    coverage = round(bound / total, 4) if total else 0
    return {"total": total, "totalNodes": total, "bound": bound, "checkedZero": checked_zero, "checked_zero": checked_zero, "unbound": unbound, "coverage": coverage, "bindingCoverage": coverage}


def execute(store_dir, expected_b2_result_sha256):
    result, host, receipt = load_sealed_b2(store_dir, expected_b2_result_sha256)
    bindings = bind_nodes(result["nodes"])
    summary = summarize(bindings)
    status = "PASS" if summary["unbound"] == 0 else "FAIL"
    payload = {"chamber": "B3", "status": status, "run_id": host.get("run_id"), "target_id": host.get("target_id"), "b2_result_sha256": host.get("b2_result_sha256"), "frozen_tree_sha256": receipt.get("frozen_tree_sha256"), "corpus": "synthetic-placeholder", "bindings": bindings, "summary": summary}
    payload["b3_result_sha256"] = canonical_sha256(payload)
    b3_dir = os.path.join(store_dir, "b3")
    write_json(os.path.join(b3_dir, "b3_result.json"), payload)
    write_json(os.path.join(b3_dir, "b3_host_state.json"), {"state": status, "b4_ready": False, "b3_result_sha256": payload["b3_result_sha256"], "b2_result_sha256": payload["b2_result_sha256"], "frozen_tree_sha256": payload["frozen_tree_sha256"], "summary": summary})
    print(json.dumps({"ok": status == "PASS", "status": status, "sealed": False, "b4_ready": False, "run_id": payload["run_id"], "target_id": payload["target_id"], "b2_result_sha256": payload["b2_result_sha256"], "b3_result_sha256": payload["b3_result_sha256"], "frozen_tree_sha256": payload["frozen_tree_sha256"], "bindings": bindings, "summary": summary}))
    return 0


def freeze(store_dir):
    b3_dir = os.path.join(store_dir, "b3")
    result_path = os.path.join(b3_dir, "b3_result.json")
    host_path = os.path.join(b3_dir, "b3_host_state.json")
    if not os.path.isfile(result_path) or not os.path.isfile(host_path):
        return fail("Cannot freeze B3 before a successful execute")
    result = read_json(result_path)
    host = read_json(host_path)
    if host.get("state") == "SEALED" and host.get("b4_ready") is True:
        receipt = read_json(os.path.join(b3_dir, "b3_freeze_receipt.json"))
        print(json.dumps({"ok": True, "status": "SEALED", "sealed": True, "b4_ready": True, "b3_result_sha256": receipt.get("b3_result_sha256"), "summary": result.get("summary")}))
        return 0
    if host.get("state") != "PASS" or result.get("status") != "PASS":
        return fail("Cannot freeze B3 from state " + str(host.get("state")) + "; must be PASS")
    check = dict(result)
    claimed = check.pop("b3_result_sha256", None)
    if claimed != host.get("b3_result_sha256") or canonical_sha256(check) != claimed:
        return fail("B3 result hash mismatch; refusing to freeze tampered bindings")
    receipt = {"chamber": "B3", "status": "SEALED", "sealed": True, "b4_ready": True, "run_id": result.get("run_id"), "target_id": result.get("target_id"), "b2_result_sha256": result.get("b2_result_sha256"), "b3_result_sha256": claimed, "frozen_tree_sha256": result.get("frozen_tree_sha256"), "summary": result.get("summary")}
    write_json(os.path.join(b3_dir, "b3_freeze_receipt.json"), receipt)
    host.update({"state": "SEALED", "b4_ready": True})
    write_json(host_path, host)
    print(json.dumps({"ok": True, "status": "SEALED", "sealed": True, "b4_ready": True, "run_id": receipt["run_id"], "target_id": receipt["target_id"], "b3_result_sha256": claimed, "summary": receipt["summary"]}))
    return 0


def status(store_dir):
    b3_dir = os.path.join(store_dir, "b3")
    host_path = os.path.join(b3_dir, "b3_host_state.json")
    if not os.path.isfile(host_path):
        print(json.dumps({"ok": True, "status": "READY", "state": "READY", "b4_ready": False}))
        return 0
    host = read_json(host_path)
    result_path = os.path.join(b3_dir, "b3_result.json")
    result = read_json(result_path) if os.path.isfile(result_path) else {}
    print(json.dumps({"ok": True, "status": host.get("state"), "state": host.get("state"), "b4_ready": host.get("b4_ready") is True, "b3_result_sha256": host.get("b3_result_sha256"), "bindings": result.get("bindings", []), "summary": host.get("summary")}))
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="B3 Bind evidence runner")
    parser.add_argument("--store-dir", required=True)
    parser.add_argument("--command", choices=["execute", "freeze", "status"], required=True)
    parser.add_argument("--b2-result-sha256", default=None)
    args = parser.parse_args(argv)
    try:
        if args.command == "execute":
            return execute(args.store_dir, args.b2_result_sha256)
        if args.command == "freeze":
            return freeze(args.store_dir)
        return status(args.store_dir)
    except Exception as exc:
        return fail(str(exc))


if __name__ == "__main__":
    sys.exit(main())
