"""MARA Leg A — Stage A1: Search-Scope Compilation / Certified A1 Disk.

Implements:
- Tab 02 behavioral instructions strictly separated from Tab 03 10-field search JSON.
- INV-A01: soc_title / naics_title strictly excluded ("titles poison the run").
- INV-A02: Candidate-blind isolation (zero candidate SDNA / Voyant corpus access).
- GOV-A03: String coercion of zip_code, naics_code, naics_alternative.
- A-CTL-M03..M10, A-CTL-O01..O03.
Pure Python 3.12 stdlib only.
"""
from __future__ import annotations

from pathlib import Path
import sys
from typing import Any

_PARENT = str(Path(__file__).resolve().parent.parent)
if _PARENT not in sys.path:
    sys.path.insert(0, _PARENT)

from common import canonical_json_sha256, utc_now_iso

ALLOWED_10_SEARCH_FIELDS = (
    "soc_code",
    "soc_alternative",
    "naics_code",
    "naics_alternative",
    "zip_code",
    "max_miles",
    "min_run",
    "max_run",
    "anti_pattern",
    "collect_all_criteria_for_anti_pattern",
)
POISON_TITLE_FIELDS = frozenset({"soc_title", "naics_title"})
RELOCATED_TAB02_FIELDS = frozenset({"task", "route", "rules", "station_contracts", "return_this", "run_id", "source_url", "folders"})
FORBIDDEN_CANDIDATE_KEYS = frozenset({"candidate_vault", "sdna_atoms", "voyant_corpus_url", "corpus_url", "person_json", "resume_text"})

TAB02_BEHAVIORAL_INSTRUCTIONS = {
    "identity": "SDNA Scout Agent",
    "mission": "Search, retrieve, and return job postings within supplied JSON parameters only.",
    "candidate_blind": True,
    "soc_naics_non_exclusion": True,
    "never_fabricate_codes": True,
    "unpublished_classification_discovery": "ALLOW_EXPANSION",
}


class A1CompilationError(ValueError):
    """Raised when A1 search JSON violates INV-A01, INV-A02, or Tab 03 schema."""


def _coerce_code_str(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, float) and val.is_integer():
        return str(int(val))
    s = str(val).strip()
    if s.endswith(".0") and s[:-2].isdigit():
        return s[:-2]
    return s


def compile_certified_a1_disk(
    search_params: dict[str, Any],
    disk_id: str = "DISK-RUN1",
    cartridge_id: str = "CART-RUN1",
    payload_id: str = "PAY-RUN1",
    assigned_agent_id: str | None = None,
) -> dict[str, Any]:
    """Compile and certify an immutable A1 Disk from Tab 03 10-field search JSON."""
    if not isinstance(search_params, dict):
        raise A1CompilationError("search_params must be a dict")

    # INV-A02: Candidate-blind isolation
    cand_leak = FORBIDDEN_CANDIDATE_KEYS & set(search_params.keys())
    if cand_leak:
        raise A1CompilationError(f"INV-A02 Candidate-blind violation in A1: {sorted(cand_leak)}")

    # INV-A01: Title exclusion rule
    poison = POISON_TITLE_FIELDS & set(search_params.keys())
    if poison:
        raise A1CompilationError(f"INV-A01 Title exclusion violation ('titles poison the run'): {sorted(poison)}")

    # Strict separation of Tab 02 vs Tab 03
    relocated = RELOCATED_TAB02_FIELDS & set(search_params.keys())
    if relocated:
        raise A1CompilationError(f"Tab 02 fields must not appear in Tab 03 search JSON: {sorted(relocated)}")

    # GOV-A03: String coercion for zip_code, naics_code, naics_alternative
    normalized = {
        "soc_code": _coerce_code_str(search_params.get("soc_code")),
        "soc_alternative": _coerce_code_str(search_params.get("soc_alternative")),
        "naics_code": _coerce_code_str(search_params.get("naics_code")),
        "naics_alternative": _coerce_code_str(search_params.get("naics_alternative")),
        "zip_code": _coerce_code_str(search_params.get("zip_code")),
        "max_miles": int(search_params.get("max_miles", 20)),
        "min_run": int(search_params.get("min_run", 5)),
        "max_run": int(search_params.get("max_run", 15)),
        "anti_pattern": search_params.get("anti_pattern"),
        "collect_all_criteria_for_anti_pattern": bool(search_params.get("collect_all_criteria_for_anti_pattern", False)),
    }

    if not normalized["soc_code"] or not normalized["naics_code"] or not normalized["zip_code"]:
        raise A1CompilationError("soc_code, naics_code, and zip_code are required non-empty strings")
    if normalized["max_miles"] <= 0 or normalized["min_run"] < 1 or normalized["max_run"] < normalized["min_run"]:
        raise A1CompilationError("Invalid max_miles, min_run, or max_run bounds")
    if normalized["max_run"] > 25:
        raise A1CompilationError("max_run cannot exceed 25 results per disk")

    disk = {
        "disk_id": disk_id,
        "cartridge_id": cartridge_id,
        "payload_id": payload_id,
        "certification": "CERTIFIED_A1_STANDALONE_v1",
        "assigned_agent_id": assigned_agent_id,
        "candidate_blind": True,
        "search_params_10": normalized,
        "behavioral_instructions_tab02": dict(TAB02_BEHAVIORAL_INSTRUCTIONS),
        "compiled_at": utc_now_iso(),
    }
    disk["disk_sha256"] = canonical_json_sha256(disk, exclude_top_key="disk_sha256")
    return disk


def run_acceptance_tests() -> None:
    raw_params = {
        "soc_code": "43-9021",
        "soc_alternative": "15-1299",
        "naics_code": 518210.0,
        "naics_alternative": 541690.0,
        "zip_code": 48393.0,
        "max_miles": 20,
        "min_run": 5,
        "max_run": 15,
        "anti_pattern": None,
        "collect_all_criteria_for_anti_pattern": False,
    }
    disk = compile_certified_a1_disk(raw_params)
    assert disk["search_params_10"]["naics_code"] == "518210"
    assert disk["search_params_10"]["naics_alternative"] == "541690"
    assert disk["search_params_10"]["zip_code"] == "48393"

    # INV-A01: soc_title rejected
    try:
        compile_certified_a1_disk({**raw_params, "soc_title": "Data Entry Keyer"})
        raise AssertionError("Expected A1CompilationError for soc_title")
    except A1CompilationError:
        pass

    # INV-A02: candidate SDNA rejected
    try:
        compile_certified_a1_disk({**raw_params, "voyant_corpus_url": "https://voyant.example"})
        raise AssertionError("Expected A1CompilationError for voyant_corpus_url")
    except A1CompilationError:
        pass

    print("ALL_A1_ACCEPTANCE_TESTS_PASSED")


if __name__ == "__main__":
    run_acceptance_tests()
