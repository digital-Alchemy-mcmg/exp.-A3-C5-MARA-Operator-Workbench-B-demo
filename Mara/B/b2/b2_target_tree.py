"""MARA Leg B — Stage B2: Target Tree (MARA_B2_Build_Spec.md).

Candidate-blind Parachute target tree builder, C1-C5 host checks, D1-D3 canonical digest,
explicit freeze, and Person JSON vs Voyant dispatch split. Pure Python 3 stdlib only.
"""
from __future__ import annotations

from dataclasses import dataclass, field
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
    """Raised when B1 is not SEALED or B2 lifecycle state is invalid."""


class B2ValidationError(ValueError):
    """Raised when host checks C1-C5 fail."""


class B2ResolutionError(KeyError):
    """Raised when resolving a Cube plane identifier or unknown address against frozen B2."""


class B2DispatchError(ValueError):
    """Raised when branch_assignments is missing a mapping for a dispatchable node."""


@dataclass(frozen=True)
class B2AccessControl:
    grants: frozenset[str] | set[str] = field(default_factory=lambda: set(REQUIRED_B2_GRANTS))

    def assert_access(self) -> None:
        missing = REQUIRED_B2_GRANTS - set(self.grants)
        if missing:
            raise B2AccessDeniedError(f"B2 access denied; missing grants: {sorted(missing)}")


def compute_frozen_tree_sha256(root_role: str, nodes: dict[str, Any]) -> str:
    """D1-D3: recursive key-sorted compact UTF-8 JSON SHA-256 over {root_role, nodes}."""
    return canonical_json_sha256({"root_role": root_role, "nodes": nodes})


def resolve_frozen_address(frozen_b2: dict[str, Any], address: str) -> dict[str, Any]:
    """Resolve an exact target-tree address; reject Cube plane identifiers and unknown addresses."""
    if not isinstance(address, str) or address.startswith(CUBE_PLANE_PREFIX):
        raise B2ResolutionError(f"Cube plane identifier {address!r} is outside B2 target address space")
    nodes = frozen_b2.get("nodes", {})
    for node in nodes.values():
        if node.get("address") == address:
            return node
    raise B2ResolutionError(f"Unknown B2 target address: {address!r}")


def prepare_dispatch(
    frozen_b2: dict[str, Any],
    branch_assignments: dict[str, str],
    person_json_addresses: set[str] | None = None,
    corpus_url: str = "",
) -> dict[str, Any]:
    """Split frozen B2 nodes into Person JSON routes and Voyant branch dispatches."""
    if frozen_b2.get("state") != "SEALED" or not frozen_b2.get("frozen_tree_sha256"):
        raise B2StateError("Cannot prepare dispatch against an unfrozen B2 tree")

    person_addrs = set(person_json_addresses or set())
    person_json_routes: list[dict[str, Any]] = []
    voyant_dispatches: list[dict[str, Any]] = []
    frozen_sha = frozen_b2["frozen_tree_sha256"]

    for node in frozen_b2["nodes"].values():
        addr = node["address"]
        if addr in person_addrs:
            person_json_routes.append({
                "address": addr,
                "node_id": node["node_id"],
                "label": node["label"],
                "classification": node["classification"],
                "weight": node["weight"],
                "route": "DIRECT_PERSON_JSON",
                "frozen_tree_sha256": frozen_sha,
            })
        else:
            if addr not in branch_assignments or not branch_assignments[addr]:
                raise B2DispatchError(f"Missing branch mapping for B2 address {addr!r}; holding dispatch")
            voyant_dispatches.append({
                "address": addr,
                "node_id": node["node_id"],
                "label": node["label"],
                "classification": node["classification"],
                "weight": node["weight"],
                "branch": branch_assignments[addr],
                "corpus_url": corpus_url,
                "frozen_tree_sha256": frozen_sha,
            })

    return {
        "frozen_tree_sha256": frozen_sha,
        "person_json_routes": person_json_routes,
        "voyant_dispatches": voyant_dispatches,
    }


class B2Host:
    """B2 Target Tree host enforcing P1-P4, C1-C5, Parachute addressing, and READY -> PASS -> SEALED."""

    def __init__(self, access_control: B2AccessControl | None = None) -> None:
        self.access_control = access_control if access_control is not None else B2AccessControl()
        self.state: str = "READY"
        self.b3_ready: bool = False
        self.result: dict[str, Any] | None = None

    def execute(
        self,
        sealed_a_envelope: dict[str, Any],
        b1_host_or_state: B1Host | str,
        b1_result: dict[str, Any],
        admitted_target_text_sha256: str,
    ) -> dict[str, Any]:
        if self.state != "READY":
            raise B2StateError(f"B2Host must be READY; current state is {self.state}")

        try:
            # P2: B1 must be SEALED
            b1_state = b1_host_or_state.state if isinstance(b1_host_or_state, B1Host) else b1_host_or_state
            if b1_state != "SEALED":
                raise B2StateError(f"B1 must be SEALED before B2 execution; got {b1_state!r}")

            # P3: READ on TEMPORARY_TARGET_TAGS
            self.access_control.assert_access()

            # Candidate & raw-text blindness check
            forbidden = {"raw_posting", "candidate_vault", "sdna_atoms", "voyant_triples", "person_json"}
            present_forbidden = forbidden & set(sealed_a_envelope.keys())
            if present_forbidden:
                raise B2ValidationError(f"Forbidden material in B2 input: {sorted(present_forbidden)}")

            # C1: Nonempty taxonomy + matching run_id/target_id/digest
            z_state = sealed_a_envelope.get("Z_state", {})
            env_run_id = sealed_a_envelope.get("run_id") or z_state.get("run_id")
            env_target_id = sealed_a_envelope.get("target_id") or z_state.get("target_id")
            if not env_run_id or not env_target_id:
                raise B2ValidationError("C1 failed: missing run_id or target_id in SealedAEnvelope")
            if b1_result.get("run_id") != env_run_id or b1_result.get("target_id") != env_target_id:
                raise B2ValidationError("C1 failed: run_id/target_id mismatch between envelope and B1Result")

            taxonomy = sealed_a_envelope.get("A_scout", {}).get("requirements_taxonomy")
            if not isinstance(taxonomy, list) or len(taxonomy) == 0:
                raise B2ValidationError("C1 failed: requirements_taxonomy must be non-empty")

            # C3: B1 source digest == admitted target-text commitment
            b1_receipt = b1_result.get("receipt", {})
            if b1_receipt.get("target_source_sha256") != admitted_target_text_sha256:
                raise B2ValidationError("C3 failed: B1 target_source_sha256 != admitted_target_text_sha256")

            # C2: 1 tag per requirement, unique sequential tag_ids, receipt counts == actual tags
            tags = b1_result.get("tags", [])
            if len(tags) != len(taxonomy):
                raise B2ValidationError(f"C2 failed: tag count {len(tags)} != taxonomy count {len(taxonomy)}")

            actual_matched = sum(1 for t in tags if t.get("source_match") is True)
            actual_unmatched = sum(1 for t in tags if t.get("source_match") is False)
            if (
                b1_receipt.get("tag_count") != len(tags)
                or b1_receipt.get("matched_count") != actual_matched
                or b1_receipt.get("unmatched_count") != actual_unmatched
            ):
                raise B2ValidationError("C2 failed: B1 receipt counts do not match actual tags")

            seen_tag_ids: set[str] = set()
            for idx, (req, tag) in enumerate(zip(taxonomy, tags), start=1):
                expected_tag_id = f"tag-b1-{idx:03d}"
                tid = tag.get("tag_id")
                if tid != expected_tag_id or tid in seen_tag_ids:
                    raise B2ValidationError(f"C2 failed: expected unique sequential {expected_tag_id!r}, got {tid!r}")
                seen_tag_ids.add(tid)

                # C4: positional label & classification match
                req_class = req.get("classification")
                if req_class not in ("HARD_REQUIREMENT", "SOFT_REQUIREMENT"):
                    raise B2ValidationError(f"C4 failed: invalid classification {req_class!r}")
                if tag.get("requirement_label") != req.get("label") or tag.get("classification") != req_class:
                    raise B2ValidationError(f"C4 failed: positional mismatch at index {idx - 1}")

                # C5: span & UTF-16 excerpt invariants
                s_match = tag.get("source_match")
                s_start = tag.get("span_start")
                s_end = tag.get("span_end")
                s_excerpt = tag.get("source_excerpt")
                if not isinstance(s_start, int) or not isinstance(s_end, int) or not isinstance(s_excerpt, str):
                    raise B2ValidationError(f"C5 failed: invalid trace types at {tid}")
                if s_match is True:
                    if s_start < 0 or s_end <= s_start or utf16_len(s_excerpt) != (s_end - s_start):
                        raise B2ValidationError(f"C5 failed: invalid matched span/UTF-16 length at {tid}")
                elif s_match is False:
                    if s_start != 0 or s_end != 0 or s_excerpt != "":
                        raise B2ValidationError(f"C5 failed: invalid unmatched sentinel at {tid}")
                else:
                    raise B2ValidationError(f"C5 failed: non-boolean source_match at {tid}")

            # Parachute reference profile mapping
            hard_counter = 0
            soft_counter = 0
            nodes: dict[str, Any] = {}
            for req, tag in zip(taxonomy, tags):
                if req["classification"] == "HARD_REQUIREMENT":
                    hard_counter += 1
                    address = f"1.{hard_counter}"
                    node_id = f"node.req.hard.{hard_counter:02d}"
                    classification = "HARD_CORE"
                    weight = "CRITICAL_STAR"
                else:
                    soft_counter += 1
                    address = f"2.{soft_counter}"
                    node_id = f"node.req.soft.{soft_counter:02d}"
                    classification = "ORGANIZATIONAL"
                    weight = "STRONG_TILDE"

                nodes[node_id] = {
                    "node_id": node_id,
                    "address": address,
                    "label": req["label"],
                    "classification": classification,
                    "weight": weight,
                    "source_trace": {
                        "tag_id": tag["tag_id"],
                        "source_match": tag["source_match"],
                        "span_start": tag["span_start"],
                        "span_end": tag["span_end"],
                        "source_excerpt": tag["source_excerpt"],
                    },
                }

            first_label = taxonomy[0].get("label")
            root_role = f"Target Role: {env_target_id}" if first_label else env_target_id
            frozen_sha = compute_frozen_tree_sha256(root_role, nodes)

            b2_result = {
                "run_id": env_run_id,
                "target_id": env_target_id,
                "state": "PASS",
                "root_role": root_role,
                "nodes": nodes,
                "frozen_tree_sha256": frozen_sha,
                "receipt": {
                    "stage": "B2",
                    "timestamp": utc_now_iso(),
                    "node_count": len(nodes),
                    "hard_core_count": hard_counter,
                    "organizational_count": soft_counter,
                    "frozen_tree_sha256": frozen_sha,
                },
            }
            self.result = b2_result
            self.state = "PASS"
            self.b3_ready = False
            return b2_result
        except Exception:
            self.state = "FAIL"
            self.b3_ready = False
            self.result = None
            raise

    def freeze(self) -> dict[str, Any]:
        if self.state != "PASS" or self.result is None:
            raise B2StateError(f"Cannot freeze B2 from state {self.state!r}; must be PASS")
        self.state = "SEALED"
        self.b3_ready = True
        self.result["state"] = "SEALED"
        return self.result


def run_acceptance_tests() -> None:
    raw_posting = "Operations Supervisor needed for team scheduling and ServSafe compliance."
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
    sidecar = {"sidecar_id": "SC-2", "status": "ACTIVE", "raw_posting": raw_posting, "raw_posting_sha256": sha}

    b1 = B1Host(B1AccessControl())
    b1_res = b1.execute(envelope, sidecar)

    # 1. Unsealed B1 must fail at B2
    b2_unsealed = B2Host()
    try:
        b2_unsealed.execute(envelope, b1, b1_res, sha)
        raise AssertionError("Expected B2StateError for unsealed B1")
    except B2StateError:
        assert b2_unsealed.state == "FAIL"

    b1.seal()

    # 2. Valid B2 execute -> PASS (b3_ready False) -> freeze -> SEALED (b3_ready True)
    b2 = B2Host()
    res = b2.execute(envelope, b1, b1_res, sha)
    assert b2.state == "PASS" and b2.b3_ready is False
    assert res["receipt"]["hard_core_count"] + res["receipt"]["organizational_count"] == res["receipt"]["node_count"] == 3
    frozen = b2.freeze()
    assert b2.state == "SEALED" and b2.b3_ready is True
    assert compute_frozen_tree_sha256(frozen["root_role"], frozen["nodes"]) == frozen["frozen_tree_sha256"]

    # 3. Cube plane rejection & dispatch split
    try:
        resolve_frozen_address(frozen, "Plane 03")
        raise AssertionError("Expected B2ResolutionError for Plane 03")
    except B2ResolutionError:
        pass

    dispatch = prepare_dispatch(
        frozen,
        branch_assignments={"1.1": "ops", "1.2": "team"},
        person_json_addresses={"2.1"},
        corpus_url="https://voyant.example/corpus/test",
    )
    assert len(dispatch["person_json_routes"]) == 1
    assert len(dispatch["voyant_dispatches"]) == 2

    # 4. Missing branch mapping holds dispatch
    try:
        prepare_dispatch(frozen, branch_assignments={"1.1": "ops"}, person_json_addresses={"2.1"})
        raise AssertionError("Expected B2DispatchError")
    except B2DispatchError:
        pass

    print("ALL_B2_ACCEPTANCE_TESTS_PASSED")


if __name__ == "__main__":
    run_acceptance_tests()
