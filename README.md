# MARA A1 computational extraction

This package contains the unchanged A1 search-scope compiler from the local
`mara_local (1).zip` archive. It compiles a Certified Disk. Job retrieval
belongs to the archived A2 dispatch. The deployed workbench accepted a supplied
Certified Disk and did not supply this compiler. A Git origin and commit for
these exact source bytes are unverified. The frozen Leg A reference documents
are included for comparison and describe Scout launch and return behavior.

## Runtime

Use Python 3.12. No package installation, credentials or workbench service is
required. Preserve the extraction layout. Run the existing embedded acceptance
suite from the ZIP root:

```text
python -B Mara/A/a1/a1_scout_compile.py
```

## Invoke from an external Python operator interface

Put the extracted `Mara/A` directory on that process's import path. Import
`compile_certified_a1_disk` from `a1.a1_scout_compile` and call it with a Tab 03
dictionary and the optional identifiers:

```python
from a1.a1_scout_compile import compile_certified_a1_disk
disk = compile_certified_a1_disk(
    {"soc_code": "43-9021", "naics_code": "518210", "zip_code": "48393"},
    disk_id="DISK-OPERATOR-01",
)
```

Read the result from the return value and serialize it in the caller when file
output is needed. The module has no service, polling, or result-download API.
The manifest describes the accepted data, output shape, exceptions and A2
handoff. The deployed workbench has a different ingress expectation for
`run_id`. No downstream chamber is included or invoked.

The historical Pillar A receipt is a retained report, not a new result for
this extraction. The independently extracted test log records the actual
compiler checks for this ZIP. The archived A1-only pytest test bodies are
preserved as excerpts. The embedded suite and the extracted smoke test require
only the standard library.
