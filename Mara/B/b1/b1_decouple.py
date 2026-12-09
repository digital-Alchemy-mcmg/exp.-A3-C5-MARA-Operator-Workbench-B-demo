"""MARA Leg B — Stage B1: Decouple (MARA_B1_Build_Spec.md).

Candidate-blind target requirement decoupling against stationary sidecar raw_posting.
Pure Python 3 stdlib only.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
import sys
import tempfile
from typing import Any

_PARENT = str(Path(__file__).resolve().parent.parent)
if _PARENT not in sys.path:
    sys.path.insert(0, _PARENT)

from common import atomic_write_json, utf8_sha256, utc_now_iso

VALID_CLASSIFICATIONS = frozenset({"HARD_REQUIREMENT", "SOFT_REQUIREMENT"})
REQUIRED_B1_GRANTS = frozenset({"READ:RAW_TARGET_TEXT", "WRITE:TEMPORARY_TARGET_TAGS"})


class B1AccessDeniedError(PermissionError):
    """Raised when B1 lacks READ:RAW_TARGET_TEXT or WRITE:TEMPORARY_TARGET_TAGS."""


class B1IngressError(ValueError):
    """Raised when B1 ingress prerequisites (3-way SHA-256, identity, taxonomy) fail."""


class B1StateError(RuntimeError):
    """Raised on invalid B1 lifecycle state transitions."""


@dataclass(frozen=True)
class B1AccessControl:
    grants: frozenset[str] | set[str] = field(default_factory=lambda: set(REQUIRED_B1_GRANTS))

    def assert_access(self) -> None:
        missing = REQUIRED_B1_GRANTS - set(self.grants)
        if missing:
            raise B1AccessDeniedError(f"B1 access denied; missing grants: {sorted(missing)}")


def utf16_len(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def py_index_to_utf16_offset(text: str, py_index: int) -> int:
    return utf16_len(text[:py_index])


def _build_lower_index_map(text: str) -> tuple[str, list[int]]:
    """Build lowercased text and char-level mapping from lower index -> original text index."""
    lower_chars: list[str] = []
    lower_to_orig: list[int] = []
    for orig_idx, ch in enumerate(text):
        for lc in ch.lower():
            lower_chars.append(lc)
            lower_to_orig.append(orig_idx)
    return "".join(lower_chars), lower_to_orig


def match_requirement_in_posting(raw_posting: str, search_text: str) -> dict[str, Any]:
    """Pass 1 (exact case-insensitive) then Pass 2 (500-char/20-step >=30% token window -> 200-char slice)."""
    if not search_text or not raw_posting:
        return {"source_match": False, "span_start": 0, "span_end": 0, "source_excerpt": ""}

    # Pass 1: Exact case-insensitive substring match with lower->original index mapping
    lower_text, lower_to_orig = _build_lower_index_map(raw_posting)
    search_lower = search_text.lower()
    l_idx = lower_text.find(search_lower)
    if l_idx != -1 and search_lower:
        orig_start = lower_to_orig[l_idx]
        orig_end = lower_to_orig[l_idx + len(search_lower) - 1] + 1
        excerpt = raw_posting[orig_start:orig_end]
        span_start = py_index_to_utf16_offset(raw_posting, orig_start)
        span_end = py_index_to_utf16_offset(raw_posting, orig_end)
        assert (span_end - span_start) == utf16_len(excerpt)
        return {
            "source_match": True,
            "span_start": span_start,
            "span_end": span_end,
            "source_excerpt": excerpt,
        }

    # Pass 2: Token-window fallback (windows indexed directly on original raw_posting)
    tokens = [tok for tok in search_lower.split() if len(tok) >= 3]
    if not tokens:
        return {"source_match": False, "span_start": 0, "span_end": 0, "source_excerpt": ""}

    best_score = 0
    best_offset: int | None = None
    n = len(raw_posting)
    pos = 0
    while pos < n and (n - pos) >= 50:
        window_lower = raw_posting[pos : pos + 500].lower()
        score = sum(1 for tok in tokens if tok in window_lower)
        if score > best_score:
            best_score = score
            best_offset = pos
        pos += 20

    if best_offset is not None and (best_score / len(tokens)) >= 0.30:
        end_idx = min(best_offset + 200, n)
        excerpt = raw_posting[best_offset:end_idx]
        span_start = py_index_to_utf16_offset(raw_posting, best_offset)
        span_end = py_index_to_utf16_offset(raw_posting, end_idx)
        assert (span_end - span_start) == utf16_len(excerpt)
        return {
            "source_match": True,
            "span_start": span_start,
            "span_end": span_end,
            "source_excerpt": excerpt,
        }

    return {"source_match": False, "span_start": 0, "span_end": 0, "source_excerpt": ""}


class B1Host:
    """B1 Decouple host enforcing candidate-blindness, 3-way SHA-256, and READY -> PASS -> SEALED."""

    def __init__(self, access_control: B1AccessControl | None = None) -> None:
        self.access_control = access_control if access_control is not None else B1AccessControl()
        self.state: str = "READY"
        self.result: dict[str, Any] | None = None

    def execute(
        self,
        sealed_a_envelope: dict[str, Any],
        sidecar: dict[str, Any],
        expected_run_id: str | None = None,
        expected_target_id: str | None = None,
        expected_candidate_id: str | None = None,
        output_path: Path | None = None,
    ) -> dict[str, Any]:
        if self.state != "READY":
            raise B1StateError(f"B1Host must be READY to execute; current state is {self.state}")

        try:
            self.access_control.assert_access()

            # Candidate-blind runtime check
            forbidden_keys = {"candidate_vault", "sdna_atoms", "voyant_triples", "raw_html", "person_json"}
            present_forbidden = forbidden_keys & set(sealed_a_envelope.keys())
            if present_forbidden:
                raise B1IngressError(f"Candidate/forbidden material in B1 envelope: {sorted(present_forbidden)}")

            z_state = sealed_a_envelope.get("Z_state", {})
            run_id = sealed_a_envelope.get("run_id") or z_state.get("run_id")
            target_id = sealed_a_envelope.get("target_id") or z_state.get("target_id")
            candidate_id = sealed_a_envelope.get("candidate_id") or z_state.get("candidate_id")

            if not run_id or not target_id:
                raise B1IngressError("Missing run_id or target_id in sealed_a_envelope")
            if expected_run_id is not None and run_id != expected_run_id:
                raise B1IngressError(f"run_id mismatch: {run_id!r} != {expected_run_id!r}")
            if expected_target_id is not None and target_id != expected_target_id:
                raise B1IngressError(f"target_id mismatch: {target_id!r} != {expected_target_id!r}")
            if expected_candidate_id is not None and candidate_id != expected_candidate_id:
                raise B1IngressError(f"candidate_id mismatch: {candidate_id!r} != {expected_candidate_id!r}")

            if sidecar.get("status") not in (None, "ACTIVE"):
                raise B1IngressError(f"Sidecar is not ACTIVE: {sidecar.get('status')!r}")

            raw_posting = sidecar.get("raw_posting")
            if not isinstance(raw_posting, str) or not raw_posting:
                raise B1IngressError("Sidecar raw_posting must be a non-empty string")

            # Strict 3-way SHA-256 equality over exact UTF-8 raw_posting (never alias captured_text_sha256)
            fresh_sha = utf8_sha256(raw_posting)
            sidecar_sha = sidecar.get("raw_posting_sha256")
            envelope_sha = sealed_a_envelope.get("original_content_sha256")
            if not isinstance(sidecar_sha, str) or not isinstance(envelope_sha, str):
                raise B1IngressError("Missing sidecar raw_posting_sha256 or sealed A original_content_sha256")
            if not (fresh_sha == sidecar_sha == envelope_sha):
                raise B1IngressError(
                    f"3-way SHA-256 mismatch: fresh={fresh_sha}, sidecar={sidecar_sha}, envelope={envelope_sha}"
                )

            a_scout = sealed_a_envelope.get("A_scout", {})
            taxonomy = a_scout.get("requirements_taxonomy")
            if not isinstance(taxonomy, list) or len(taxonomy) == 0:
                raise B1IngressError("A_scout.requirements_taxonomy must be a non-empty list")

            tags: list[dict[str, Any]] = []
            matched_count = 0
            unmatched_count = 0

            for idx, req in enumerate(taxonomy, start=1):
                classification = req.get("classification")
                if classification not in VALID_CLASSIFICATIONS:
                    raise B1IngressError(f"Invalid requirement classification: {classification!r}")
                label = req.get("label", "")
                wording = req.get("wording", "")
                search_text = wording if isinstance(wording, str) and wording.strip() else label
                if not isinstance(label, str) or not label.strip():
                    raise B1IngressError(f"Requirement at index {idx - 1} missing non-empty label")

                match_info = match_requirement_in_posting(raw_posting, search_text)
                if match_info["source_match"]:
                    matched_count += 1
                else:
                    unmatched_count += 1

                tags.append({
                    "tag_id": f"tag-b1-{idx:03d}",
                    "requirement_label": label,
                    "classification": classification,
                    "source_match": match_info["source_match"],
                    "span_start": match_info["span_start"],
                    "span_end": match_info["span_end"],
                    "source_excerpt": match_info["source_excerpt"],
                })

            b1_result = {
                "run_id": run_id,
                "target_id": target_id,
                "tags": tags,
                "receipt": {
                    "stage": "B1",
                    "timestamp": utc_now_iso(),
                    "tag_count": len(tags),
                    "matched_count": matched_count,
                    "unmatched_count": unmatched_count,
                    "target_source_sha256": fresh_sha,
                },
            }

            if output_path is not None:
                atomic_write_json(output_path, b1_result)

            self.result = b1_result
            self.state = "PASS"
            return b1_result
        except Exception:
            self.state = "FAIL"
            self.result = None
            raise

    def seal(self) -> dict[str, Any]:
        if self.state != "PASS" or self.result is None:
            raise B1StateError(f"Cannot seal B1 from state {self.state!r}; must be PASS")
        self.state = "SEALED"
        return self.result


def run_acceptance_tests() -> None:
    raw_posting = (
        "🚀 Operations Supervisor needed for 2nd shift warehouse logistics and inventory audits in Wixom MI. "
        "Must lead team scheduling and daily safety huddles."
    )
    sha = utf8_sha256(raw_posting)
    envelope = {
        "run_id": "RUN-B1-TEST",
        "target_id": "TGT-B1-TEST",
        "candidate_id": "CAND-B1-TEST",
        "original_content_sha256": sha,
        "Z_state": {"target_id": "TGT-B1-TEST"},
        "A_scout": {
            "requirements_taxonomy": [
                {"requirement_id": "req-hard-001", "label": "Operations Supervisor", "classification": "HARD_REQUIREMENT", "wording": "Operations Supervisor"},
                {"requirement_id": "req-hard-002", "label": "Inventory Audits", "classification": "HARD_REQUIREMENT", "wording": ""},
                {"requirement_id": "req-soft-001", "label": "Kubernetes Architect", "classification": "SOFT_REQUIREMENT", "wording": "Kubernetes Architect"},
            ],
            "keyword_lexicon": ["warehouse", "logistics"],  # must be excluded
        },
    }
    sidecar = {"sidecar_id": "SC-1", "status": "ACTIVE", "raw_posting": raw_posting, "raw_posting_sha256": sha}

    # 1. Positive + UTF-16 offset + wording->label fallback + unmatched sentinel + seal
    with tempfile.TemporaryDirectory() as tmp:
        out_file = Path(tmp) / "b1_result.json"
        host = B1Host()
        res = host.execute(envelope, sidecar, expected_run_id="RUN-B1-TEST", expected_target_id="TGT-B1-TEST", output_path=out_file)
        assert host.state == "PASS"
        assert out_file.exists()
        assert res["receipt"]["tag_count"] == 3
        assert res["receipt"]["matched_count"] == 2
        assert res["receipt"]["unmatched_count"] == 1
        assert res["tags"][0]["span_start"] == 3  # '🚀 ' = 2 + 1 UTF-16 units
        assert res["tags"][0]["source_excerpt"] == "Operations Supervisor"
        assert res["tags"][1]["source_match"] is True
        assert res["tags"][2] == {
            "tag_id": "tag-b1-003",
            "requirement_label": "Kubernetes Architect",
            "classification": "SOFT_REQUIREMENT",
            "source_match": False,
            "span_start": 0,
            "span_end": 0,
            "source_excerpt": "",
        }
        sealed = host.seal()
        assert host.state == "SEALED" and sealed == res

    # 2. Access denied -> B1AccessDeniedError & 0 partial files
    with tempfile.TemporaryDirectory() as tmp:
        out_file = Path(tmp) / "should_not_exist.json"
        denied = B1Host(B1AccessControl(grants=set()))
        try:
            denied.execute(envelope, sidecar, output_path=out_file)
            raise AssertionError("Expected B1AccessDeniedError")
        except B1AccessDeniedError:
            assert denied.state == "FAIL"
            assert not out_file.exists()

    # 3. 3-way SHA-256 mismatch fails closed (never alias captured_text_sha256)
    bad_env = dict(envelope)
    bad_env["original_content_sha256"] = "0" * 64
    bad_env["captured_text_sha256"] = sha
    host_sha = B1Host()
    try:
        host_sha.execute(bad_env, sidecar)
        raise AssertionError("Expected B1IngressError on 3-way SHA mismatch")
    except B1IngressError:
        assert host_sha.state == "FAIL"

    # 4. Unsealed cannot seal
    fresh = B1Host()
    try:
        fresh.seal()
        raise AssertionError("Expected B1StateError")
    except B1StateError:
        pass

    # 5. U+0130 ('İ ') Unicode lowercasing expansion regression test (Pass 1 & Pass 2)
    u0130_posting = "\u0130 Prepare records for daily warehouse inventory compliance audits in Wixom MI."
    u0130_p1 = match_requirement_in_posting(u0130_posting, "Prepare records")
    assert u0130_p1["source_match"] is True
    assert u0130_p1["source_excerpt"] == "Prepare records"
    assert u0130_p1["span_start"] == 2
    assert (u0130_p1["span_end"] - u0130_p1["span_start"]) == utf16_len(u0130_p1["source_excerpt"])

    u0130_p2 = match_requirement_in_posting(u0130_posting, "warehouse inventory auditing experience")
    assert u0130_p2["source_match"] is True
    assert u0130_p2["source_excerpt"].startswith("\u0130 Prepare records")
    assert (u0130_p2["span_end"] - u0130_p2["span_start"]) == utf16_len(u0130_p2["source_excerpt"])

    print("ALL_B1_ACCEPTANCE_TESTS_PASSED")


if __name__ == "__main__":
    run_acceptance_tests()
