import hashlib
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / "Mara/A"))
from a1.a1_scout_compile import A1CompilationError, compile_certified_a1_disk

data = {"soc_code": "43-9021", "naics_code": 518210.0, "zip_code": 48393.0}
disk = compile_certified_a1_disk(data, disk_id="DISK-EXTRACTION", assigned_agent_id="VERIFY")
assert len(disk["search_params_10"]) == 10
assert disk["disk_id"] == "DISK-EXTRACTION"
assert disk["certification"] == "CERTIFIED_A1_STANDALONE_v1"
assert disk["search_params_10"]["zip_code"] == "48393"
assert disk["search_params_10"]["max_run"] == 15
assert "run_id" not in disk
unsigned = {key: value for key, value in disk.items() if key != "disk_sha256"}
encoded = json.dumps(unsigned, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
assert disk["disk_sha256"] == hashlib.sha256(encoded).hexdigest()
for changed in ({**data, "soc_title": "forbidden"}, {**data, "candidate_vault": {}},
                {**data, "run_id": "forbidden"}, {**data, "max_run": 26},
                {**data, "zip_code": None}):
    try:
        compile_certified_a1_disk(changed)
    except A1CompilationError:
        pass
    else:
        raise AssertionError("A1 accepted input intended to be rejected")
print("PASS: imported compiler, normalized Disk, independent SHA-256 and five rejection cases")
print(json.dumps(disk, indent=2))
