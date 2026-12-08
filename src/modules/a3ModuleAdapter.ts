import {
  ChamberModuleAdapter,
  ChamberModuleResult,
  ChamberOutputPreview,
  ChamberVerificationCheck,
} from '../types/mara';

export interface A3ArtifactRef {
  artifact_id: string;
  path: string;
  sha256: string;
}

export interface A3ManualSubmitPayload {
  raw_posting: string;
  company: string | null;
  title: string | null;
  location: string | null;
  pay: string | null;
  source_url: string | null;
  run_id: string | null;
  store_dir?: string;
  intake_ref?: A3ArtifactRef;
  prior_a3_ref?: A3ArtifactRef;
  prior_observation_uuid?: string | null;
  prior_first_commit_utc?: string | null;
  prior_receipt_id?: string | null;
}

export interface A3PreservedParsedPayload {
  observation_index: number;
  original_observation_id: string;
  source_kind: string;
  submission_id: string;
  run_id: string;
  company: string | null;
  title: string | null;
  location: string | null;
  pay: string | null;
  raw_posting: string;
  posting_text_status: string;
  source_url: string | null;
  missing_url_exception: boolean;
  missing_url_reason: string | null;
  retrieval_route: string | null;
  occupation_code_published: string | null;
  industry_code_published: string | null;
  code_verification_needed: boolean;
  original_content_sha256: string;
}

export interface A3SidecarObservation {
  observation_uuid: string;
  original_observation_id: string;
  record_index: number;
  source_url: string | null;
  source_pointer: string;
  preserved_parsed_payload: A3PreservedParsedPayload;
}

export interface A3SidecarData {
  sidecar_id: string;
  version: number;
  first_commit_utc: string;
  expires_at_utc: string;
  lineage: {
    ingress_mode: string;
    submission_id: string;
    raw_posting_sha256: string;
    submitted_at: string;
    manual_intake_sha256: string;
    run_id: string;
    disk_id: null | string;
    disk_sha256: null | string;
    dispatch_id: null | string;
    runner_id: null | string;
  };
  observations: A3SidecarObservation[];
  indexes: Record<string, unknown>;
}

export interface A3ResultRecord {
  stage: 'A3';
  ingress_mode: string;
  operation_id: string;
  observation_count: number;
  sidecar_url: string;
  sidecar_sha256: string;
  envelope_ref: A3ArtifactRef;
  a3_receipt_ref: A3ArtifactRef;
  a3_receipt: {
    receipt_id: string;
    stage: 'A3';
    ingress_mode: string;
    operation_id: string;
    first_commit_utc: string;
    producer_actor_id: string;
    a2_intake_ref: A3ArtifactRef;
    submission_id: string | null;
    sidecar_url: string;
    sidecar_sha256: string;
    envelope_snapshot_sha256: string;
    observation_count: number;
  };
}

export interface A3EnvelopeRecord {
  schema_version: string;
  envelope_id: string;
  ingress_mode: string;
  run_id: string;
  disk_id: string | null;
  submission_id: string | null;
  stage_state: string;
  sidecar_url: string;
  sidecar_sha256: string;
  producer_actor_id: string;
  receipt_refs: A3ArtifactRef[];
}

export interface A3ManualSuccessResponse {
  ok: true;
  store_dir: string;
  intake_ref: A3ArtifactRef;
  intake: {
    destination: string;
    state: string;
    ingress_mode: string;
    submission_id: string;
    run_id: string;
    submitted_at: string;
    disk_id: string | null;
    cartridge_id: string | null;
    payload_id: string | null;
    disk_sha256: string | null;
    dispatch_id: string | null;
    runner_id: string | null;
    execution_status: string | null;
    raw_submission_ref: A3ArtifactRef;
    raw_posting_sha256: string;
    parsed_records: A3PreservedParsedPayload[];
    blockers: unknown[];
    intake_sha256: string;
  };
  raw_submission: {
    schema_version: string;
    submission_id: string;
    run_id: string;
    source_kind: string;
    submitted_at: string;
    raw_posting: string;
    raw_posting_sha256: string;
    metadata: {
      company: string | null;
      title: string | null;
      location: string | null;
      pay: string | null;
      source_url: string | null;
    };
  };
  a3_result: A3ResultRecord;
  sidecar: A3SidecarData;
  envelope: A3EnvelopeRecord;
}

interface A3ManualErrorResponse {
  ok: false;
  errorType?: string;
  message?: string;
}

function literalOrNull(value: string | null | undefined): string {
  return value === null || value === undefined ? 'null' : value;
}

async function sha256HexUtf8(text: string): Promise<string | null> {
  if (typeof globalThis.crypto?.subtle === 'undefined') {
    return null;
  }
  const bytes = new TextEncoder().encode(text);
  const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function buildA3HumanPreview(data: A3ManualSuccessResponse): ChamberOutputPreview {
  const { intake, a3_result, sidecar, envelope, store_dir } = data;
  const obs = sidecar.observations[0];
  const preserved = obs.preserved_parsed_payload;

  return {
    kind: 'composite',
    title: `A3 Evidence Processing · ${a3_result.a3_receipt.receipt_id}`,
    blocks: [
      {
        kind: 'table',
        title: 'A3 Commit, Sidecar & Traveling Envelope',
        columns: ['Field', 'Value'],
        rows: [
          ['ingress_mode', a3_result.ingress_mode],
          ['submission_id', intake.submission_id],
          ['run_id', intake.run_id],
          ['raw_posting_sha256', intake.raw_posting_sha256],
          ['intake_sha256', intake.intake_sha256],
          ['observation_uuid', obs.observation_uuid],
          ['original_observation_id', obs.original_observation_id],
          ['producer_actor_id', a3_result.a3_receipt.producer_actor_id],
          ['sidecar_url', a3_result.sidecar_url],
          ['sidecar_sha256', a3_result.sidecar_sha256],
          ['first_commit_utc', sidecar.first_commit_utc],
          ['expires_at_utc', sidecar.expires_at_utc],
          ['envelope_id', envelope.envelope_id],
          ['a3_receipt.receipt_id', a3_result.a3_receipt.receipt_id],
          ['operation_id', a3_result.operation_id],
          ['store_dir', store_dir],
        ],
      },
      {
        kind: 'table',
        title: 'Bypassed A1 / A2 Lineage (Non-Forgery Verification)',
        columns: ['Field', 'Value'],
        rows: [
          ['disk_id', literalOrNull(intake.disk_id)],
          ['disk_sha256', literalOrNull(intake.disk_sha256)],
          ['dispatch_id', literalOrNull(intake.dispatch_id)],
          ['runner_id', literalOrNull(intake.runner_id)],
          ['execution_status', literalOrNull(intake.execution_status)],
        ],
      },
      {
        kind: 'table',
        title: 'Optional Manual Metadata (null when omitted)',
        columns: ['Field', 'Value'],
        rows: [
          ['company', literalOrNull(preserved.company)],
          ['title', literalOrNull(preserved.title)],
          ['location', literalOrNull(preserved.location)],
          ['pay', literalOrNull(preserved.pay)],
          ['source_url', literalOrNull(preserved.source_url)],
          ['missing_url_exception', String(preserved.missing_url_exception)],
          ['missing_url_reason', literalOrNull(preserved.missing_url_reason)],
        ],
      },
      {
        kind: 'text',
        title: 'Preserved raw_posting (verbatim)',
        text: preserved.raw_posting,
      },
    ],
  };
}

export const a3ModuleAdapter: ChamberModuleAdapter = {
  moduleId: 'a3.a3_evidence_processor',
  moduleName: 'MARA A3 Evidence Processor (Python)',
  moduleVersion: 'SCOUT_MANUAL_SUBMISSION_v1',
  executionMode: 'live_module',
  requiredDependencies: [
    {
      id: 'dep-a3-python-runtime',
      kind: 'external_service',
      name: 'Host Python bridge (/api/chambers/a3/manual-submit)',
      requiredVersion: 'Python 3.12.x declared (stdlib only)',
    },
    {
      id: 'dep-a3-source',
      kind: 'module',
      name: 'Mara/A/a3/a3_evidence_processor.py',
      requiredVersion: 'sha256:31f425394060cd7e',
    },
    {
      id: 'dep-a3-common-source',
      kind: 'module',
      name: 'Mara/A/common.py',
      requiredVersion: 'sha256:3a48436ba0197d8a',
    },
  ],
  startRun(submission, callbacks) {
    const controller = new AbortController();
    const payload = (submission.payload ?? {}) as A3ManualSubmitPayload;
    const opSuffix =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID().slice(0, 8)
        : String(Date.now());
    const operationId = `OP-${submission.runId}-${opSuffix}`;

    const requestBody: Record<string, unknown> = {
      raw_posting: payload.raw_posting,
      company: payload.company,
      title: payload.title,
      location: payload.location,
      pay: payload.pay,
      source_url: payload.source_url,
      run_id: payload.run_id,
      operation_id: operationId,
    };

    if (payload.prior_a3_ref && payload.intake_ref && payload.store_dir) {
      requestBody.store_dir = payload.store_dir;
      requestBody.intake_ref = payload.intake_ref;
      requestBody.prior_a3_ref = payload.prior_a3_ref;
    }

    callbacks.onEvent({
      level: 'info',
      stage: payload.prior_a3_ref ? 'retry_process_a3' : 'adapt_and_process_a3',
      message: payload.prior_a3_ref
        ? `Invoking Python process_a3 retry (${operationId}) reusing intake_ref ${payload.intake_ref?.artifact_id}`
        : `Invoking Python adapt_manual_submission_to_prepared_intake + process_a3 (${operationId})`,
    });

    fetch('/api/chambers/a3/manual-submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json()) as A3ManualSuccessResponse | A3ManualErrorResponse;

        if (!res.ok || !data.ok) {
          const errData = data as A3ManualErrorResponse;
          callbacks.onFailure({
            code: errData.errorType ?? `HTTP_${res.status}`,
            message: errData.message ?? `A3 manual submission failed (HTTP ${res.status}).`,
            stage: 'process_a3',
            retryable: true,
            occurredAt: new Date().toISOString(),
          });
          return;
        }

        const success = data as A3ManualSuccessResponse;
        const obs = success.sidecar.observations[0];
        const preserved = obs.preserved_parsed_payload;
        const clientSha = await sha256HexUtf8(payload.raw_posting);

        const shaParityMatch =
          success.raw_submission.raw_posting_sha256 === success.intake.raw_posting_sha256 &&
          success.intake.raw_posting_sha256 === success.sidecar.lineage.raw_posting_sha256 &&
          success.sidecar.lineage.raw_posting_sha256 === preserved.original_content_sha256 &&
          (clientSha === null || clientSha === success.intake.raw_posting_sha256);

        const verbatimMatch =
          success.raw_submission.raw_posting === payload.raw_posting &&
          preserved.raw_posting === payload.raw_posting;

        const nonForgeryNullsPass =
          success.intake.disk_id === null &&
          success.intake.disk_sha256 === null &&
          success.intake.dispatch_id === null &&
          success.intake.runner_id === null &&
          success.intake.execution_status === null &&
          success.sidecar.lineage.disk_id === null &&
          success.sidecar.lineage.disk_sha256 === null &&
          success.sidecar.lineage.dispatch_id === null &&
          success.sidecar.lineage.runner_id === null &&
          success.envelope.disk_id === null;

        const ttlMs =
          Date.parse(success.sidecar.expires_at_utc) -
          Date.parse(success.sidecar.first_commit_utc);
        const ttlExact30Days = ttlMs === 30 * 24 * 60 * 60 * 1000;

        const checks: ChamberVerificationCheck[] = [
          {
            id: 'chk-a3-sha256-parity',
            label: 'SHA-256 parity (raw_posting vs raw_posting_sha256 vs sidecar)',
            expected: clientSha ?? success.intake.raw_posting_sha256,
            observed: success.sidecar.lineage.raw_posting_sha256,
            evidence: `intake=${success.intake.raw_posting_sha256.slice(0, 12)}..., sidecar=${preserved.original_content_sha256.slice(0, 12)}..., verbatim=${String(verbatimMatch)}`,
            status: shaParityMatch && verbatimMatch ? 'pass' : 'fail',
          },
          {
            id: 'chk-a3-non-forgery',
            label: 'A1/A2 non-forgery check (disk_id === null, dispatch_id === null)',
            expected: 'disk_id=null, disk_sha256=null, dispatch_id=null, runner_id=null, execution_status=null',
            observed: `disk_id=${String(success.intake.disk_id)}, dispatch_id=${String(success.intake.dispatch_id)}`,
            evidence: `ingress_mode=${success.a3_result.ingress_mode}`,
            status: nonForgeryNullsPass ? 'pass' : 'fail',
          },
          {
            id: 'chk-a3-sidecar-ttl',
            label: '30-day UTC sidecar lifecycle',
            expected: 'expires_at_utc = first_commit_utc + 30 days',
            observed: `${success.sidecar.first_commit_utc} -> ${success.sidecar.expires_at_utc}`,
            evidence: success.a3_result.sidecar_url,
            status: ttlExact30Days ? 'pass' : 'fail',
          },
        ];

        let retryInvariantFailed = false;
        if (payload.prior_a3_ref) {
          const sameUuid = obs.observation_uuid === payload.prior_observation_uuid;
          const sameCommit = success.sidecar.first_commit_utc === payload.prior_first_commit_utc;
          const newReceipt =
            success.a3_result.a3_receipt.receipt_id !== payload.prior_receipt_id;
          retryInvariantFailed = !(sameUuid && sameCommit && newReceipt);

          checks.push({
            id: 'chk-a3-retry-invariants',
            label: 'Retry invariants (same observation_uuid & first_commit_utc, new receipt_id)',
            expected: `uuid=${payload.prior_observation_uuid}, first_commit_utc=${payload.prior_first_commit_utc}, receipt_id!=${payload.prior_receipt_id}`,
            observed: `uuid=${obs.observation_uuid}, first_commit_utc=${success.sidecar.first_commit_utc}, receipt_id=${success.a3_result.a3_receipt.receipt_id}`,
            evidence: `prior_a3_ref=${payload.prior_a3_ref.artifact_id}`,
            status: retryInvariantFailed ? 'fail' : 'pass',
          });
        }

        checks.push({
          id: 'chk-a4-downstream-status',
          label: 'Downstream A4 Integrity freeze status',
          expected: 'Not connected in Manual Job Ingress A3 phase',
          observed: 'Not connected (Start disabled)',
          evidence: `Artifacts persisted under ${success.store_dir}`,
          status: 'pending',
        });

        const hasFailure =
          !shaParityMatch || !verbatimMatch || !nonForgeryNullsPass || !ttlExact30Days || retryInvariantFailed;

        callbacks.onEvent({
          level: 'info',
          stage: 'completed',
          message: `Committed ${success.a3_result.a3_receipt.receipt_id} · uuid=${obs.observation_uuid} · sidecar=${success.a3_result.sidecar_url}`,
        });

        const result: ChamberModuleResult = {
          runId: submission.runId,
          attemptNumber: submission.attemptNumber,
          completedAt: new Date().toISOString(),
          artifactId: success.a3_result.a3_receipt.receipt_id,
          artifactVersion: `${success.a3_result.ingress_mode} (${obs.observation_uuid.slice(0, 8)})`,
          schemaOrFormat: success.envelope.schema_version,
          artifactLocation: `${success.store_dir} (staged downstairs — not approved)`,
          payload: success,
          humanPreview: buildA3HumanPreview(success),
          warnings: [
            'A1 Search setup & A2 Runner dispatch bypassed (OPERATOR_SUPPLIED_TEXT; disk_id=null, dispatch_id=null).',
            'A4 Integrity freeze remains Not connected until authorized.',
          ],
          provenance: {
            digest: success.a3_result.sidecar_sha256,
            generatedAt: success.sidecar.first_commit_utc,
            sourceRefs: [
              'Mara/A/a3/a3_evidence_processor.py',
              'Mara/A/common.py',
              success.store_dir,
            ],
            metadata: {
              operation_id: success.a3_result.operation_id,
              receipt_id: success.a3_result.a3_receipt.receipt_id,
              observation_uuid: obs.observation_uuid,
              first_commit_utc: success.sidecar.first_commit_utc,
              expires_at_utc: success.sidecar.expires_at_utc,
              store_dir: success.store_dir,
            },
          },
          downstreamDestination: 'A4 Integrity freeze (Not connected; Start disabled)',
          verification: {
            disposition: hasFailure ? 'failed' : 'verified',
            independentVerificationStatus: hasFailure ? 'failed' : 'verified',
            receipt: `receipt:${success.a3_result.a3_receipt.receipt_id}`,
            blockers: hasFailure ? ['A3 integrity or non-forgery verification failed.'] : [],
            checks,
          },
          metadata: {
            operation_id: success.a3_result.operation_id,
            receipt_id: success.a3_result.a3_receipt.receipt_id,
            observation_uuid: obs.observation_uuid,
            first_commit_utc: success.sidecar.first_commit_utc,
            expires_at_utc: success.sidecar.expires_at_utc,
            store_dir: success.store_dir,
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
              : 'Failed to reach /api/chambers/a3/manual-submit.',
          stage: 'process_a3',
          retryable: true,
          occurredAt: new Date().toISOString(),
        });
      });

    return {
      abort: () => controller.abort(),
    };
  },
};
