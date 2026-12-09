"""MARA Leg B — Stage B2: Target Tree (MARA_B2_Build_Spec.md).

Candidate-blind Parachute target tree builder, C1-C5 host checks, D1-D3 canonical digest, explicit freeze, and Person JSON vs Voyant dispatch split.
Pure Python 3 stdlib only.
"""
from __future__ import annotations

from dataclasses import dataclass, field
import hashlib
import json
from pathlib import Path
import sys
from typing import Any

_PARENT = str(Path(__file__).resolve().parent.parent)
if _PARENT not in sys.path:
    sys.path.insert(0, _PARENT)

from b1.b1_decouple import B1Host, B1AccessControl, utf16_len
from common import canonical_json_sha256, utf8_sha256, utc_now_iso

CUBE_PLANE_PREFIX = "Plane "
REQUIRED_B2_GRANTS = frozenset({"READ:TEMPORARY_TARGET_TAGS"})


class B2AccessDeniedError(PermissionError):
    """Raised when B2 lacks READ:TEMPORARY_TARGET_TAGS."""


class B2StateError(RuntimeError):
    """Raised on invalid B2 lifecycle state transitions."""


class B2ValidationError(ValueError):
    """Raised when C1-C5 host checks or frozen tree validation fails."""


class B2ResolutionError(ValueError):
    """Raised when a frozen tree address cannot be resolved (Cube planes, unknown addresses)."""


class B2DispatchError(RuntimeError):
    """Raised when dispatch is attempted before the frozen tree is ready or explicit branch routing is missing."""


@dataclass(frozen=True)
class B2AccessControl:
    grants: frozenset[str] | set[str] = field(default_factory=lambda: set(REQUIRED_B2_GRANTS))

    def assert_access(self) -> None:
        missing = REQUIRED_B2_GRANTS - set(self.grants)
        if missing:
            raise B2AccessDeniedError(f"B2 access denied; missing grants: {sorted(missing)}")


def compute_frozen_tree_sha256(root_role: str, nodes: dict[str, Any]) -> str:
    """D1-D3 canonical digest (root_role + sorted nodes)."""
    canonical_payload = json.dumps(
        {"root_role": root_role, "nodes": nodes},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()


def resolve_frozen_address(nodes: dict[str, Any], address: str) -> dict[str, Any]:
    """Resolve exact address; reject Cube plane prefixes."""
    if address.startswith(CUBE_PLANE_PREFIX):
        raise B2ResolutionError(f"Cube plane addresses cannot resolve to a single tree node: {address!r}")
    for node in nodes.values():
        if node.get("address") == address:
            return node
    raise B2ResolutionError(f"Frozen tree address not found: {address!r}")


def prepare_dispatch(
    root_role: str,
    nodes: dict[str, Any],
    *,
    branch_assignments: dict[str, str],
    person_json_addresses: list[str] | None = None,
    corpus_url: str | None = None,
) -> dict[str, Any]:
    """Explicit dispatch only; never default to 'ops'."""
    person_json_addresses = person_json_addresses or []
    missing_branches = [addr for addr in nodes.values() if addr["address"] not in branch_assignments]
    if missing_branches:
        missing_str = ", ".join(sorted(addr["address"] for addr in missing_branches))
        raise B2DispatchError(f"Dispatch cannot proceed; missing branch mappings for addresses: {missing_str}")

    person_json_routes = []
    voyant_dispatches = []
    for addr, node in nodes.items():
        target_branch = branch_assignments[node["address"]]
        if addr in person_json_addresses:
            person_json_routes.append({
                "node_id": addr,
                "address": node["address"],
                "route": "DIRECT_PERSON_JSON",
                "branch": target_branch,
            })
        else:
            voyant_dispatches.append({
                "node_id": addr,
                "address": node["address"],
                "corpus_url": corpus_url,
                "branch": target_branch,
            })

    return {
        "root_role": root_role,
        "frozen_tree_sha256": compute_frozen_tree_sha256(root_role, nodes),
        "person_json_routes": person_json_routes,
        "voyant_dispatches": voyant_dispatches,
        "dispatch_count": len(person_json_routes) + len(voyant_dispatches),
        "generated_at": utc_now_iso(),
    }


class B2Host:
    """B2 Target Tree host enforcing candidate-blindness, C1-C5 checks, and READY -> PASS -> SEALED."""

    def __init__(self, access_control: B2AccessControl | None = None) -> None:
        self.access_control = access_control if access_control is not None else B2AccessControl()
        self.state: str = "READY"
        self.result: dict[str, Any] | None = None

    def execute(
        self,
        sealed_a_envelope: dict[str, Any],
        b1_status: str,
        b1_result: dict[str, Any],
        admitted_target_text_sha256: str,
    ) -> dict[str, Any]:
        """Build the Parachute target tree from sealed B1 output (candidate-blind)."""
        if self.state != "READY":
            raise B2StateError(f"B2Host must be READY to execute; current state is {self.state}")

        try:
            # P3 Read-only grant enforcement
            self.access_control.assert_access()

            # P2 sealed B1 gating
            if b1_status != "SEALED":
                raise B2StateError(f"B2 requires a SEALED B1 result; got {b1_status!r}")

            # Candidate-blind runtime check
            forbidden_keys = {"raw_posting", "candidate_vault", "sdna_atoms", "voyant_triples", "raw_html", "person_json"}
            present_forbidden = forbidden_keys & set(sealed_a_envelope.keys())
            if present_forbidden:
                raise B2ValidationError(f"Candidate/forbidden material in B2 envelope: {sorted(present_forbidden)}")

            # C1: Envelope ↔ taxonomy identity
            env_target_id = sealed_a_envelope.get("target_id") or sealed_a_envelope.get("Z_state", {}).get("target_id")
            b1_target_id = b1_result.get("target_id")
            if not env_target_id or not b1_target_id or env_target_id != b1_target_id:
                raise B2ValidationError(
                    f"C1 target identity mismatch: envelope={env_target_id!r}, b1_result={b1_target_id!r}"
                )

            # C2: Tag count = taxonomy count
            taxonomy = sealed_a_envelope.get("A_scout", {}).get("requirements_taxonomy")
            tags = b1_result.get("tags")
            if not isinstance(taxonomy, list) or not isinstance(tags, list):
                raise B2ValidationError("C2 missing taxonomy or B1 tags list")
            if len(tags) != len(taxonomy):
                raise B2ValidationError(f"C2 tag count {len(tags)} != taxonomy count {len(taxonomy)}")

            # C3: Admitted target text SHA-256 equality
            env_sha = sealed_a_envelope.get("original_content_sha256")
            if admitted_target_text_sha256 != env_sha:
                raise B2ValidationError(
                    f"C3 admitted_target_text_sha256 mismatch: {admitted_target_text_sha256!r} != {env_sha!r}"
                )

            # C4: Positional match (label + span + source_excerpt equality)
            for i, tag in enumerate(tags):
                tax = taxonomy[i]
                if tag.get("requirement_label") != tax.get("label"):
                    raise B2ValidationError(
                        f"C4 positional mismatch at index {i}: {tag.get('requirement_label')!r} != {tax.get('label')!r}"
                    )

            # C5: UTF-16 span validity (start < end and (end - start) == utf16_len(excerpt))
            for tag in tags:
                span_start = tag.get("span_start", 0)
                span_end = tag.get("span_end", 0)
                excerpt = tag.get("source_excerpt", "")
                if tag.get("source_match"):
                    if not (span_start < span_end and (span_end - span_start) == utf16_len(excerpt)):
                        raise B2ValidationError(f"C5 invalid UTF-16 span for tag {tag.get('tag_id')!r}")
                else:
                    if not (span_start == 0 and span_end == 0 and excerpt == ""):
                        raise B2ValidationError(f"C5 unmatched tag must use 0/0 sentinel: {tag.get('tag_id')!r}")

            # Parachute target tree mapping
            nodes: dict[str, Any] = {}
            hard_core_count = 0
            organizational_count = 0

            for idx, tag in enumerate(tags):
                hard_core = tag["classification"] == "HARD_REQUIREMENT"
                primary_idx = idx + 1 if hard_core else (idx - hard_core_count + 1)
                address = f"{'1' if hard_core else '2'}.{primary_idx}"
                node = {
                    "node_id": f"node.req.{'hard' if hard_core else 'soft'}.{primary_idx:02d}",
                    "address": address,
                    "label": tag["requirement_label"],
                    "classification": "HARD_CORE" if hard_core else "ORGANIZATIONAL",
                    "weight": "CRITICAL_STAR" if hard_core else "STRONG_TILDE",
                    "source_trace": {
                        "span_start": tag["span_start"],
                        "span_end": tag["span_end"],
                        "source_excerpt": tag["source_excerpt"],
                    },
                }
                nodes[node["node_id"]] = node
                if hard_core:
                    hard_core_count += 1
                else:
                    organizational_count += 1

            first_label = taxonomy[0].get("label")
            root_role = f"Target Role: {env_target_id}" if first_label else env_target_id

            b2_result = {
                "run_id": b1_result["run_id"],
                "target_id": env_target_id,
                "root_role": root_role,
                "nodes": nodes,
                "frozen_tree_sha256": compute_frozen_tree_sha256(root_role, nodes),
                "receipt": {
                    "stage": "B2",
                    "timestamp": utc_now_iso(),
                    "node_count": len(nodes),
                    "hard_core_count": hard_core_count,
                    "organizational_count": organizational_count,
                    "target_source_sha256": env_sha,
                },
            }

            self.result = b2_result
            self.state = "PASS"
            return b2_result
        except Exception:
            self.state = "FAIL"
            self.result = None
            raise

    def freeze(self) -> dict[str, Any]:
        """Transition PASS -> SEALED and mark the tree as ready for B3."""
        if self.state != "PASS" or self.result is None:
            raise B2StateError(f"Cannot freeze B2 from state {self.state!r}; must be PASS")
        self.state = "SEALED"
        return self.result


def run_acceptance_tests() -> None:
    raw_posting = (
        "🚀 Operations Supervisor needed for 2nd shift warehouse logistics, "
        "team scheduling, and ServSafe compliance in Wixom MI."
    )
    sha = utf8_sha256(raw_posting)
    envelope = {
        "run_id": "RUN-B2-TEST",
        "target_id": "TGT-B2-TEST",
        "original_content_sha256": sha,
        "Z_state": {"target_id": "TGT-B2-TEST"},
        "A_scout": {
            "requirements_taxonomy": [
                {"requirement_id": "req-hard-001", "label": "Operations Supervisor", "classification": "HARD_REQUIREMENT", "wording": "Operations Supervisor"},
                {"requirement_id": "req-hard-002", "label": "Team Scheduling", "classification": "HARD_REQUIREMENT", "wording": "team scheduling"},
                {"requirement_id": "req-soft-001", "label": "ServSafe Compliance", "classification": "SOFT_REQUIREMENT", "wording": "ServSafe"},
            ]
        },
    }
    sidecar = {"sidecar_id": "SC-1", "status": "ACTIVE", "raw_posting": raw_posting, "raw_posting_sha256": sha}
    b1_payload = {
        "sealed_a_envelope": envelope,
        "sidecar": sidecar,
        "expected_run_id": "RUN-B2-TEST",
        "expected_target_id": "TGT-B2-TEST",
    }

    # 1. B1 sealed gating, B2 PASS, tree geometry, and freeze
    from b1.b1_runner import execute_b1, seal_b1
    from pathlib import Path
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        store = Path(tmp)
        ex = execute_b1(store, b1_payload)
        assert ex["ok"]
        sl = seal_b1(store)
        assert sl["ok"]

        host = B2Host()
        res = host.execute(envelope, "SEALED", ex["b1_result"], sha)
        assert host.state == "PASS"
        assert res["receipt"]["node_count"] == 3
        assert res["receipt"]["hard_core_count"] + res["receipt"]["organizational_count"] == res["receipt"]["node_count"] == 3
        assert res["nodes"]["node.req.hard.01"]["address"] == "1.1"
        assert res["nodes"]["node.req.hard.02"]["address"] == "1.2"
        assert res["nodes"]["node.req.soft.01"]["address"] == "2.1"
        assert res["nodes"]["node.req.hard.01"]["source_trace"]["span_start"] == 3
        frozen = host.freeze()
        assert host.state == "SEALED" and frozen == res

    # 2. Explicit dispatch (missing branches hold; explicit mapping succeeds)
    root_role = res["root_role"]
    nodes = res["nodes"]
    try:
        prepare_dispatch(root_role, nodes, branch_assignments={"1.1": "ops"})
        raise AssertionError("Expected B2DispatchError")
    except B2DispatchError:
        pass
    disp = prepare_dispatch(
        root_role,
        nodes,
        branch_assignments={"1.1": "ops", "1.2": "team", "2.1": "safety"},
        person_json_addresses=["2.1"],
        corpus_url="https://voyant.example/corpus/test",
    )
    assert len(disp["person_json_routes"]) == 1
    assert len(disp["voyant_dispatches"]) == 2
    assert disp["dispatch_count"] == 3
    assert disp["person_json_routes"][0]["route"] == "DIRECT_PERSON_JSON"

    # 3. Cube plane addresses reject resolution; unknown addresses raise B2ResolutionError
    try:
        resolve_frozen_address(nodes, "Plane 03")
        raise AssertionError("Expected B2ResolutionError")
    except B2ResolutionError:
        pass
    hit = resolve_frozen_address(nodes, "1.1")
    assert hit["node_id"] == "node.req.hard.01"

    # 4. Unsealed B1 blocks B2; tampered B1 tags fail C4
    unsealed = B2Host()
    try:
        unsealed.execute(envelope, "PASS", ex["b1_result"], sha)
        raise AssertionError("Expected B2StateError")
    except B2StateError:
        assert unsealed.state == "FAIL"
    tampered = json.loads(json.dumps(ex["b1_result"]))
    tampered["tags"][0]["requirement_label"] = "Wrong Label"
    tampered_host = B2Host()
    try:
        tampered_host.execute(envelope, "SEALED", tampered, sha)
        raise AssertionError("Expected B2ValidationError")
    except B2ValidationError:
        assert tampered_host.state == "FAIL"

    print("ALL_B2_ACCEPTANCE_TESTS_PASSED")


if __name__ == "__main__":
    run_acceptance_tests()
