import {
  ChamberModuleAdapter,
  ChamberModuleResult,
  ChamberOperatorDisposition,
  ChamberOutputPreview,
  ChamberPropagationResult,
  ChamberVerificationCheck,
} from '../types/mara';

const FORBIDDEN_ENVELOPE_KEYS = new Set([
  'candidate_vault',
  'sdna_atoms',
  'voyant_triples',
  'raw_html',
  'person_json',
]);

interface B1Tag {
  tag_id: string;
  requirement_label: string;
  classification: string;
  source_match: boolean;
  span_start: number;
  span_end: number;
  source_excerpt: string;
}

interface B1Receipt {
  stage: string;
  timestamp: string;
  tag_count: number;
  matched_count: number;
  unmatched_count: number;
  target_source_sha256: string;
}

interface B1Result {
  run_id: string;
  target_id: string;
  tags: B1Tag[];
  receipt: B1Receipt;
}

interface B1ExecuteSuccessResponse {
  ok: true;
  chamber: 'B1';
  status: string;
  sealed: false;
  shared_library_checked_in: false;
  approval_scope: string;
  b1_result: B1Result;
  b1_result_sha256: string;
  runtime: {
    python_executable: string;
    python_version: string;
    declared_runtime: string;
    exact_312: boolean;
    sources: Record<string, { path: string; sha256: string; verified: boolean }>;
  };
  store_refs: {
    b1_dir: string;
    envelope_path: string;
    sidecar_path: string;
    result_path: string;
    state_path: string;
  };
}

interface B1ExecuteFailureResponse {
  ok: false;
  chamber: 'B1';
  status: string;
  errorType: string;
  message: string;
  runtime?: unknown;
  store_refs?: Record<string, string>;
}

type B1ExecuteResponse = B1ExecuteSuccessResponse | B1ExecuteFailureResponse;

interface B1SealSuccessResponse {
  ok: true;
  chamber: 'B1';
  status: 'SEALED';
  sealed: true;
  approval_scope: 'LOCAL_ONLY';
  shared_library_checked_in: false;
  b1_result: B1Result;
  seal_receipt: {
    stage: string;
    state: string;
    sealed_at: string;
    run_id: string;
    target_id: string;
    b1_result_sha256: string;
    target_source_sha256: string;
    approval_scope: string;
    shared_library_checked_in: boolean;
    storage_location: string;
  };
  runtime: unknown;
  store_refs: Record<string, string>;
}

interface B1SealFailureResponse {
  ok: false;
  chamber: 'B1';
  status: string;
  errorType: string;
  message: string;
  runtime?: unknown;
}

type B1SealResponse = B1SealSuccessResponse | B1SealFailureResponse;

interface B1RequirementInput {
  requirement_id: string;
  label: string;
  classification: string;
  wording: string;
}

interface B1ExecuteInput {
  rawPosting: string;
  runId: string;
  targetId: string;
  candidateId: string | null;
  requirementsTaxonomy: B1RequirementInput[];
  lineage: 'direct' | 'manual-ingress';
}

async function sha256HexUtf8(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function utf16Length(text: string): number {
  return Array.from(text).reduce(
    (acc, ch) => acc + ((ch.codePointAt(0) ?? 0) > 0xffff ? 2 : 1),
    0,
  );
}

function buildB1EnvelopeAndSidecar(
  input: B1ExecuteInput,
  originalContentSha256: string,
): { sealed_a_envelope: Record<string, unknown>; sidecar: Record<string, unknown> } {
  const taxonomy = input.requirementsTaxonomy.map((req, idx) => ({
    requirement_id: req.requirement_id || `req-${String(idx + 1).padStart(3, '0')}`,
    label: req.label,
    classification: req.classification,
    wording: req.wording,
  }));
  const sealed_a_envelope: Record<string, unknown> = {
    ingress_mode: 'OPERATOR_SUPPLIED_TEXT',
    run_id: input.runId,
    target_id: input.targetId,
    candidate_id: input.candidateId ?? null,
    disk_id: null,
    disk_sha256: null,
    dispatch_id: null,
    company: null,
    title: null,
    source_url: null,
    original_content_sha256: originalContentSha256,
    A_scout: { requirements_taxonomy: taxonomy },
  };
  const sidecar: Record<string, unknown> = {
    sidecar_id: `SC-B1-${input.runId}`,
    status: 'ACTIVE',
    raw_posting: input.rawPosting,
    raw_posting_sha256: originalContentSha256,
  };
  return { sealed_a_envelope, sidecar };
}

function buildB1HumanPreview(b1Result: B1Result, b1ResultSha256: string): ChamberOutputPreview {
  const receiptRows = [
    { field: 'stage', value: b1Result.receipt.stage },
    { field: 'run_id', value: b1Result.run_id },
    { field: 'target_id', value: b1Result.target_id },
    { field: 'tag_count', value: String(b1Result.receipt.tag_count) },
    { field: 'matched_count', value: String(b1Result.receipt.matched_count) },
    { field: 'unmatched_count', value: String(b1Result.receipt.unmatched_count) },
    { field: 'target_source_sha256', value: b1Result.receipt.target_source_sha256 },
    { field: 'b1_result_sha256', value: b1ResultSha256 },
  ];
  const tagRows = b1Result.tags.map((tag) => ({
    tag_id: tag.tag_id,
    requirement_label: tag.requirement_label,
    classification: tag.classification,
    source_match: tag.source_match ? 'Yes' : 'No',
    span_start: String(tag.span_start),
    span_end: String(tag.span_end),
    source_excerpt: tag.source_excerpt,
  }));
  return {
    kind: 'composite',
    title: 'B1 decoupled requirement tags',
    blocks: [
      {
        kind: 'table',
        title: 'B1 receipt',
        columns: ['field', 'value'],
        rows: receiptRows,
      },
      {
        kind: 'table',
        title: 'Decoupled requirement tags',
        columns: ['tag_id', 'requirement_label', 'classification', 'source_match', 'span_start', 'span_end', 'source_excerpt'],
        rows: tagRows,
      },
    ],
  };
}

function buildB1VerificationChecks(
  sealedEnvelope: Record<string, unknown>,
  b1Result: B1Result,
  originalContentSha256: string,
): ChamberVerificationCheck[] {
  const checks: ChamberVerificationCheck[] = [];
  const receiptSha = b1Result.receipt.target_source_sha256;
  checks.push({
    id: 'b1-sha-parity',
    label: '3-way SHA-256 parity (raw_posting)',
    expected: originalContentSha256,
    observed: receiptSha,
    evidence: 'Fresh SHA-256 of raw_posting equals B1 receipt target_source_sha256.',
    status: receiptSha === originalContentSha256 ? 'pass' : 'fail',
  });
  const presentForbidden = Object.keys(sealedEnvelope).filter((key) => FORBIDDEN_ENVELOPE_KEYS.has(key));
  checks.push({
    id: 'b1-candidate-blind',
    label: 'Candidate-blindness (no forbidden keys in sealed envelope)',
    expected: 'none of candidate_vault, sdna_atoms, voyant_triples, raw_html, person_json',
    observed: presentForbidden.length === 0 ? 'none present' : presentForbidden.join(', '),
    evidence: 'Sealed A envelope keys inspected before execute.',
    status: presentForbidden.length === 0 ? 'pass' : 'fail',
  });
  const badSpans = b1Result.tags.filter(
    (tag) => tag.source_match && tag.span_end - tag.span_start !== utf16Length(tag.source_excerpt),
  );
  checks.push({
    id: 'b1-utf16-spans',
    label: 'UTF-16 span validity (span_end - span_start equals excerpt UTF-16 length)',
    expected: 'all matched tags have valid UTF-16 spans',
    observed: badSpans.length === 0 ? 'all matched tags valid' : `${badSpans.length} tag(s) with invalid spans`,
    evidence: 'Span lengths recomputed client-side from source_excerpt.',
    status: badSpans.length === 0 ? 'pass' : 'fail',
  });
  checks.push({
    id: 'b1-tag-count',
    label: 'Tag count matches receipt',
    expected: String(b1Result.receipt.tag_count),
    observed: String(b1Result.tags.length),
    evidence: 'tags.length compared to receipt.tag_count.',
    status: b1Result.tags.length === b1Result.receipt.tag_count ? 'pass' : 'fail',
  });
  const badUnmatched = b1Result.tags.filter(
    (tag) => !tag.source_match && (tag.span_start !== 0 || tag.span_end !== 0 || tag.source_excerpt !== ''),
  );
  checks.push({
    id: 'b1-unmatched-sentinel',
    label: 'Unmatched tags are zero-span sentinels',
    expected: 'unmatched tags have span 0-0 and empty excerpt',
    observed: badUnmatched.length === 0 ? 'all unmatched tags are sentinels' : `${badUnmatched.length} unmatched tag(s) not sentinels`,
    evidence: 'Unmatched tag spans and excerpts inspected.',
    status: badUnmatched.length === 0 ? 'pass' : 'fail',
  });
  return checks;
}

export const b1ModuleAdapter: ChamberModuleAdapter = {
  moduleId: 'b1.b1_decouple',
  moduleName: 'MARA B1 Decouple Posting (Python)',
  moduleVersion: 'B1_DECOUPLE_v1',
  executionMode: 'live_module',
  requiredDependencies: [
    {
      id: 'dep-python-runtime',
      kind: 'external_service',
      name: 'Host Python bridge (/api/chambers/b1/execute)',
      requiredVersion: 'Python 3.12.x declared (stdlib only)',
    },
    {
      id: 'dep-b1-source',
      kind: 'module',
      name: 'Mara/B/b1/b1_decouple.py',
      requiredVersion: 'sha256:dc3947504084381b079465d47b02964fd240e8859d7878ec4ab2b9ec20f3406e',
    },
    {
      id: 'dep-common-source',
      kind: 'module',
      name: 'Mara/B/common.py',
      requiredVersion: 'sha256:c960a884362ee6d8412e5e4e3924d7ad51eabd47fb1542eacb0274f735a0de7f',
    },
  ],
  startRun(submission, callbacks) {
    const controller = new AbortController();
    const input = (submission.payload ?? {}) as B1ExecuteInput;
    const storeDir = submission.runId;
    callbacks.onEvent({
      level: 'info',
      stage: 'decouple_posting',
      message: 'Invoking Python Mara/B/b1/b1_decouple.py via /api/chambers/b1/execute',
    });
    (async () => {
      try {
        const rawPosting = typeof input.rawPosting === 'string' ? input.rawPosting : '';
        const taxonomy = Array.isArray(input.requirementsTaxonomy) ? input.requirementsTaxonomy : [];
        if (!rawPosting.trim() || taxonomy.length === 0 || !input.runId || !input.targetId) {
          callbacks.onFailure({
            code: 'B1IngressError',
            message: 'B1 requires a non-empty raw_posting, at least one requirements_taxonomy item, run_id and target_id.',
            stage: 'decouple_posting',
            retryable: true,
          });
          return;
        }
        const originalContentSha256 = await sha256HexUtf8(rawPosting);
        const { sealed_a_envelope, sidecar } = buildB1EnvelopeAndSidecar(input, originalContentSha256);
        const res = await fetch('/api/chambers/b1/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            store_dir: storeDir,
            sealed_a_envelope,
            sidecar,
            expected_run_id: input.runId,
            expected_target_id: input.targetId,
            expected_candidate_id: input.candidateId ?? null,
          }),
          signal: controller.signal,
        });
        const data = (await res.json()) as B1ExecuteResponse;
        if (!res.ok || !data.ok) {
          const failure = data as B1ExecuteFailureResponse;
          callbacks.onFailure({
            code: failure.errorType ?? 'B1ExecuteError',
            message: failure.message ?? 'B1 execute failed.',
            stage: 'decouple_posting',
            retryable: true,
            details: data,
          });
          return;
        }
        const b1Result = data.b1_result;
        const checks = buildB1VerificationChecks(sealed_a_envelope, b1Result, originalContentSha256);
        const failedChecks = checks.filter((check) => check.status === 'fail');
        const warnings: string[] = [];
        if (b1Result.receipt.unmatched_count > 0) {
          warnings.push(
            `${b1Result.receipt.unmatched_count} requirement(s) had no source match in the posting.`,
          );
        }
        const result: ChamberModuleResult = {
          runId: submission.runId,
          attemptNumber: submission.attemptNumber,
          completedAt: new Date().toISOString(),
          artifactId: b1Result.run_id,
          artifactVersion: 'PASS',
          schemaOrFormat: 'b1_result',
          artifactLocation: `${data.store_refs.b1_dir} (staged local — not approved)`,
          payload: data,
          humanPreview: buildB1HumanPreview(b1Result, data.b1_result_sha256),
          warnings,
          provenance: {
            digest: data.b1_result_sha256,
            generatedAt: b1Result.receipt.timestamp,
            sourceRefs: [data.store_refs.result_path],
            metadata: {
              run_id: b1Result.run_id,
              target_id: b1Result.target_id,
              target_source_sha256: b1Result.receipt.target_source_sha256,
              store_dir: storeDir,
            },
          },
          downstreamDestination: 'B2 Target Tree',
          verification: {
            disposition: failedChecks.length === 0 ? 'verified' : 'failed',
            independentVerificationStatus: failedChecks.length === 0 ? 'verified' : 'failed',
            receipt: data.b1_result_sha256,
            blockers: failedChecks.map((check) => check.label),
            checks,
          },
        };
        callbacks.onComplete(result);
      } catch (err) {
        if (controller.signal.aborted) return;
        callbacks.onFailure({
          code: 'B1ExecuteError',
          message: err instanceof Error ? err.message : 'B1 execute failed.',
          stage: 'decouple_posting',
          retryable: true,
        });
      }
    })();
    return { abort: () => controller.abort() };
  },
  async onOperatorDisposition(
    disposition: ChamberOperatorDisposition,
  ): Promise<ChamberPropagationResult | void> {
    if (disposition.decision !== 'approved') {
      return;
    }
    const storeDir = disposition.runId ?? '';
    if (!storeDir) {
      return { ok: false, errorMessage: 'B1 seal failed: no run id for the B1 store.' };
    }
    const res = await fetch('/api/chambers/b1/seal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store_dir: storeDir }),
    });
    const data = (await res.json()) as B1SealResponse;
    if (!res.ok || !data.ok || data.status !== 'SEALED') {
      const failure = data as B1SealFailureResponse;
      return {
        ok: false,
        errorMessage: failure.message ?? 'B1 seal failed.',
        sharedLibraryPersisted: false,
      };
    }
    return {
      ok: true,
      sharedLibraryPersisted: false,
      readBackVerified: false,
    };
  },
};
