import {
  ChamberModuleAdapter,
  ChamberModuleResult,
  ChamberOutputPreview,
  ChamberVerificationCheck,
} from '../types/mara';

interface A1CompilePayload {
  search_params: Record<string, unknown>;
  disk_id: string;
  cartridge_id: string;
  payload_id: string;
  assigned_agent_id: string | null;
}

interface CertifiedA1Disk {
  disk_id: string;
  cartridge_id: string;
  payload_id: string;
  certification: string;
  assigned_agent_id: string | null;
  candidate_blind: boolean;
  search_params_10: {
    soc_code: string;
    soc_alternative: string;
    naics_code: string;
    naics_alternative: string;
    zip_code: string;
    max_miles: number;
    min_run: number;
    max_run: number;
    anti_pattern: string | null;
    collect_all_criteria_for_anti_pattern: boolean;
  };
  behavioral_instructions_tab02: Record<string, unknown>;
  compiled_at: string;
  disk_sha256: string;
}

interface A1CompileSuccessResponse {
  ok: true;
  disk: CertifiedA1Disk;
  runtime: {
    pythonExecutable: string;
    pythonVersion: string;
    declaredRuntime: string;
    a1ScriptSha256: string;
    commonScriptSha256: string;
    a1ScriptMatched: boolean;
    commonScriptMatched: boolean;
    digestVerified: boolean;
  };
}

interface A1CompileErrorResponse {
  ok: false;
  errorType?: string;
  message?: string;
  runtime?: {
    pythonVersion?: string | null;
    declaredRuntime?: string;
  };
}

function buildDiskHumanPreview(disk: CertifiedA1Disk): ChamberOutputPreview {
  const sp = disk.search_params_10;
  const tab02 = disk.behavioral_instructions_tab02;

  return {
    kind: 'composite',
    title: `Certified A1 Disk · ${disk.disk_id}`,
    blocks: [
      {
        kind: 'table',
        title: 'Disk metadata & integrity',
        columns: ['Field', 'Value'],
        rows: [
          ['disk_id', disk.disk_id],
          ['cartridge_id', disk.cartridge_id],
          ['payload_id', disk.payload_id],
          ['certification', disk.certification],
          ['assigned_agent_id', disk.assigned_agent_id ?? 'null'],
          ['candidate_blind', String(disk.candidate_blind)],
          ['compiled_at', disk.compiled_at],
          ['disk_sha256', disk.disk_sha256],
        ],
      },
      {
        kind: 'table',
        title: 'Normalized Tab 03 parameters (search_params_10)',
        columns: ['Field', 'Value'],
        rows: [
          ['soc_code', sp.soc_code],
          ['soc_alternative', sp.soc_alternative || '""'],
          ['naics_code', sp.naics_code],
          ['naics_alternative', sp.naics_alternative || '""'],
          ['zip_code', sp.zip_code],
          ['max_miles', sp.max_miles],
          ['min_run', sp.min_run],
          ['max_run', sp.max_run],
          ['anti_pattern', sp.anti_pattern ?? 'null'],
          [
            'collect_all_criteria_for_anti_pattern',
            String(sp.collect_all_criteria_for_anti_pattern),
          ],
        ],
      },
      {
        kind: 'table',
        title: 'Tab 02 behavioral instructions (behavioral_instructions_tab02)',
        columns: ['Key', 'Value'],
        rows: Object.entries(tab02).map(([k, v]) => [k, String(v)]),
      },
    ],
  };
}

export const a1ModuleAdapter: ChamberModuleAdapter = {
  moduleId: 'a1.a1_scout_compile',
  moduleName: 'MARA A1 Search-Scope Compiler (Python)',
  moduleVersion: 'CERTIFIED_A1_STANDALONE_v1',
  executionMode: 'live_module',
  requiredDependencies: [
    {
      id: 'dep-python-runtime',
      kind: 'external_service',
      name: 'Host Python bridge (/api/chambers/a1/compile)',
      requiredVersion: 'Python 3.12.x declared (stdlib only)',
    },
    {
      id: 'dep-a1-source',
      kind: 'module',
      name: 'Mara/A/a1/a1_scout_compile.py',
      requiredVersion: 'sha256:e77cf5153e32c6f7',
    },
    {
      id: 'dep-common-source',
      kind: 'module',
      name: 'Mara/A/common.py',
      requiredVersion: 'sha256:3a48436ba0197d8a',
    },
  ],
  startRun(submission, callbacks) {
    const controller = new AbortController();
    const payload = (submission.payload ?? {}) as A1CompilePayload;

    callbacks.onEvent({
      level: 'info',
      stage: 'compile_certified_a1_disk',
      message: 'Invoking Python Mara/A/a1/a1_scout_compile.py via /api/chambers/a1/compile',
    });

    fetch('/api/chambers/a1/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json()) as A1CompileSuccessResponse | A1CompileErrorResponse;

        if (!res.ok || !data.ok) {
          const errData = data as A1CompileErrorResponse;
          callbacks.onFailure({
            code: errData.errorType ?? `HTTP_${res.status}`,
            message: errData.message ?? `A1 compilation failed (HTTP ${res.status}).`,
            stage: 'compile_certified_a1_disk',
            retryable: true,
            occurredAt: new Date().toISOString(),
            details: errData.runtime,
          });
          return;
        }

        const { disk, runtime } = data as A1CompileSuccessResponse;
        const warnings: string[] = [];

        if (runtime.pythonVersion && !runtime.pythonVersion.includes('3.12')) {
          warnings.push(
            `Runtime version note: executed with ${runtime.pythonVersion}; INTEGRATION_MANIFEST declares ${runtime.declaredRuntime}.`
          );
        }

        warnings.push(
          'Unresolved A2 handoff contract discrepancy: Certified A1 Disk omits run_id (Tab 03 rejects run_id), whereas deployed workbench A2 ingress expects run_id on the disk (INTEGRATION_MANIFEST.json -> a2_handoff).'
        );

        warnings.push(
          'Unresolved provenance note: Git repository/commit linking extracted files to deployment is null; source verified via SHA-256 archive manifest only.'
        );

        callbacks.onEvent({
          level: 'info',
          stage: 'completed',
          message: `Compiled ${disk.disk_id} (${disk.certification}) · sha256=${disk.disk_sha256.slice(0, 12)}...`,
        });

        const checks: ChamberVerificationCheck[] = [
          {
            id: 'chk-source-sha256',
            label: 'Preserved Python source SHA-256 verification',
            expected: 'Matches INTEGRATION_MANIFEST & SHA256SUMS.txt',
            observed:
              runtime.a1ScriptMatched && runtime.commonScriptMatched ? 'Matched' : 'Mismatch',
            evidence: `a1_scout_compile.py=${runtime.a1ScriptSha256.slice(0, 12)}..., common.py=${runtime.commonScriptSha256.slice(0, 12)}...`,
            status: runtime.a1ScriptMatched && runtime.commonScriptMatched ? 'pass' : 'fail',
          },
          {
            id: 'chk-disk-sha256',
            label: 'Certified Disk canonical SHA-256 verification',
            expected: disk.disk_sha256,
            observed: runtime.digestVerified ? disk.disk_sha256 : 'Digest mismatch',
            evidence: 'Independent Node canonical JSON SHA-256 verification',
            status: runtime.digestVerified ? 'pass' : 'fail',
          },
          {
            id: 'chk-inv-a01-a02',
            label: 'INV-A01 / INV-A02 / Tab 02 isolation',
            expected: 'candidate_blind=true, no title poison or candidate keys',
            observed: `candidate_blind=${String(disk.candidate_blind)}`,
            evidence: 'Enforced by compile_certified_a1_disk',
            status: disk.candidate_blind ? 'pass' : 'fail',
          },
          {
            id: 'chk-a2-run-id-discrepancy',
            label: 'A2 handoff contract compatibility (run_id)',
            expected: 'Deployed disk ingress expects run_id on disk',
            observed: 'run_id absent on Certified A1 Disk (rejected in Tab 03 input)',
            evidence: 'INTEGRATION_MANIFEST.json -> a2_handoff',
            status: 'warning',
          },
          {
            id: 'chk-runtime-version',
            label: 'Declared vs host Python runtime',
            expected: runtime.declaredRuntime,
            observed: runtime.pythonVersion,
            evidence: runtime.pythonExecutable,
            status: runtime.pythonVersion.includes('3.12') ? 'pass' : 'warning',
          },
        ];

        const integrityFailed =
          !runtime.digestVerified || !runtime.a1ScriptMatched || !runtime.commonScriptMatched;

        const result: ChamberModuleResult = {
          runId: submission.runId,
          attemptNumber: submission.attemptNumber,
          completedAt: disk.compiled_at,
          artifactId: disk.disk_id,
          artifactVersion: `${disk.certification} (${disk.disk_sha256.slice(0, 12)})`,
          schemaOrFormat: disk.certification,
          artifactLocation: 'Local inspection workspace (unapproved)',
          payload: disk,
          humanPreview: buildDiskHumanPreview(disk),
          warnings,
          provenance: {
            digest: disk.disk_sha256,
            generatedAt: disk.compiled_at,
            sourceRefs: [
              'Mara/A/a1/a1_scout_compile.py',
              'Mara/A/common.py',
              'INTEGRATION_MANIFEST.json',
            ],
          },
          downstreamDestination:
            'A2 Runner dispatch and return (unconnected; requires operator authorization & run_id handoff resolution)',
          verification: {
            disposition: integrityFailed ? 'failed' : 'verified',
            independentVerificationStatus: integrityFailed ? 'failed' : 'verified',
            receipt: `sha256:${disk.disk_sha256.slice(0, 16)}`,
            blockers: integrityFailed
              ? ['Disk or source SHA-256 verification failed.']
              : [],
            checks,
          },
        };

        callbacks.onComplete(result);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        callbacks.onFailure({
          code: 'NETWORK_OR_BRIDGE_ERROR',
          message:
            err instanceof Error
              ? err.message
              : 'Failed to reach /api/chambers/a1/compile.',
          stage: 'compile_certified_a1_disk',
          retryable: true,
          occurredAt: new Date().toISOString(),
        });
      });

    return {
      abort: () => controller.abort(),
    };
  },
};
