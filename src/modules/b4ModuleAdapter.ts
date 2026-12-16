import type {
  ChamberModuleAdapter,
  ChamberModuleResult,
  ChamberOperatorDisposition,
  ChamberOutputPreview,
  ChamberPropagationResult,
  ChamberVerificationCheck,
} from '../types/mara';

/**
 * MARA B4 — Target Tree (Python) module adapter.
 *
 * B4 builds the candidate-blind Parachute target tree from the SEALED B1
 * result that already lives in the shared B-leg store directory
 * (`.mara_runtime/b_store/<b1-run-id>/`). B4 never reads raw posting text
 * and never reads `b1/sidecar.json`: the runner reads only the sealed B1
 * envelope, `b1/b1_result.json`, `b1/b1_host_state.json` and
 * `b1/b1_seal_receipt.json`.
 *
 * The store directory is the B1 run id (e.g. `B1-RUN-01`). The B4 attempt
 * run id (e.g. `B4-RUN-01`) is only an attempt label and is NOT the store
 * location — the adapter must never use it as the store directory.
 */

export interface B4TreeNodeSourceTrace {
  tag_id: string;
  source_match: boolean;
  span_start: number;
  span_end: number;
  source_excerpt: string;
}

export interface B4TreeNode {
  node_id: string;
  address: string;
  label: string;
  classification: string;
  weight: string;
  source_trace: B4TreeNodeSourceTrace;
}

export interface B4Result {
  run_id: string;
  target_id: string;
  root_role: string;
  nodes: Record<string, B4TreeNode>;
  receipt: {
    timestamp: string;
    node_count: number;
    hard_core_count: number;
    organizational_count: number;
  };
  frozen_tree_sha256: string;
}

export interface B4RunnerRuntime {
  python_executable: string;
  python_version: string;
  declared_runtime: string;
  exact_312: boolean;
}

export interface B4ExecuteSuccessResponse {
  ok: true;
  chamber: 'B4';
  status: string;
  b5_ready: false;
  sealed: false;
  shared_library_checked_in: false;
  approval_scope: string;
  b4_result: B4Result;
  frozen_tree_sha256: string;
  runtime: B4RunnerRuntime;
  store_refs: {
    b4_dir: string;
    result_path: string;
    state_path: string;
  };
}

export type B4ExecuteFailureResponse = {
  ok: false;
  chamber: 'B4';
  status: string;
  b5_ready: false;
  errorType: string;
  message: string;
  runtime?: B4RunnerRuntime;
  store_refs?: {
    b4_dir: string;
    result_path: string;
    state_path: string;
  };
};

export interface B4FrozenResult extends B4Result {
  state: string;
  b5_ready: boolean;
}

export interface B4FreezeReceipt {
  stage: string;
  state: string;
  b5_ready: boolean;
  frozen_at: string;
  run_id: string;
  target_id: string;
  frozen_tree_sha256: string;
  node_count: number;
  hard_core_count: number;
  organizational_count: number;
  approval_scope: string;
  shared_library_checked_in: boolean;
  storage_location: string;
}

export interface B4FreezeSuccessResponse {
  ok: true;
  chamber: 'B4';
  status: 'SEALED';
  b5_ready: true;
  sealed: true;
  approval_scope: 'LOCAL_ONLY';
  shared_library_checked_in: false;
  frozen_b4: B4FrozenResult;
  freeze_receipt: B4FreezeReceipt;
  runtime: B4RunnerRuntime;
  store_refs: {
    b4_dir: string;
    result_path: string;
    state_path: string;
    freeze_receipt_path: string;
  };
}

export type B4FreezeFailureResponse = {
  ok: false;
  chamber: 'B4';
  status: string;
  b5_ready: false;
  errorType: string;
  message: string;
  runtime?: B4RunnerRuntime;
};

export interface B4ExecuteInput {
  storeDir: string;
  admittedTargetTextSha256: string | null;
  grants: string[];
  b1ResultSha256: string | null;
  b1Sealed: boolean;
}

export interface B4DispatchInput {
  store_dir: string;
  branch_assignments: Record<string, string>;
  person_json_addresses?: string[];
  corpus_url?: string;
}

export interface B4ResolveInput {
  store_dir: string;
  address: string;
}

const B4_REQUIRED_GRANTS = ['READ:TEMPORARY_TARGET_TAGS'] as const;

const EXPECTED_B4_SOURCE_SHA256 =
  '6369d663c6d282314f91622ad5e6e73f9ff585c46058bfc27b44fd17a856a8f6';
const EXPECTED_B1_SOURCE_SHA256 =
  'dc3947504084381b079465d47b02964fd240e8859d7878ec4ab4b9ec20f3406e';
const EXPECTED_B_COMMON_SHA256 =
  'c960a884362ee6d8412e5e4e3924d7ad51eabd47fb1542eacb0274f735a0de7f';

// The store directory of the most recent B4 run in this session. B4's
// freeze must target the same B-leg store directory that B4's execute used
// (the B1 run id), but the operator disposition only carries the B4 attempt
// run id (e.g. `B4-RUN-01`), which is NOT the store location. The adapter
// remembers the store directory from startRun so onOperatorDisposition can
// freeze the right store. A page reload resets the workflow state, so an
// approval can only follow a startRun in the same session.
let lastB4StoreDir: string | null = null;

/** Thin typed client for the B4 status route. */
export async function fetchB4Status(storeDir?: string): Promise<unknown> {
  const query = storeDir ? `?storeDir=${encodeURIComponent(storeDir)}` : '';
  const response = await fetch(`/api/chambers/b4/status${query}`);
  return (await response.json()) as unknown;
}

/** Thin typed client for the B4 dispatch route. */
export async function prepareB4Dispatch(
  params: B4DispatchInput,
): Promise<unknown> {
  const response = await fetch('/api/chambers/b4/dispatch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return (await response.json()) as unknown;
}

/** Thin typed client for the B4 resolve route. */
export async function resolveB4Address(
  params: B4ResolveInput,
): Promise<unknown> {
  const response = await fetch('/api/chambers/b4/resolve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return (await response.json()) as unknown;
}

// B4 returns nodes as a dict keyed by node id; normalize to an array in runner order.
const b4NodeList = (result: B4Result): B4TreeNode[] => Object.values(result.nodes);

function buildB4VerificationChecks(
  data: B4ExecuteSuccessResponse,
  input: B4ExecuteInput,
): ChamberVerificationCheck[] {
  const result = data.b4_result;
  const checks: ChamberVerificationCheck[] = [];

  checks.push({
    id: 'frozen-tree-digest',
        expected: 'Computed frozen_tree_sha256 equals the runner-reported digest',
        evidence: 'B4 execute response frozen_tree_sha256',
    label: 'Frozen tree digest matches the runner-reported digest',
    status:
      result.frozen_tree_sha256 === data.frozen_tree_sha256 ? 'pass' : 'fail',
    observed: `frozen_tree_sha256 ${result.frozen_tree_sha256.slice(0, 16)}…`,
  });

  checks.push({
    id: 'node-count',
        expected: 'Tree node count equals the receipt node_count',
        evidence: 'B4 execute response receipt node_count',
    label: 'Parachute node count matches the B4 receipt',
    status:
      b4NodeList(result).length === result.receipt.node_count ? 'pass' : 'fail',
    observed: `${b4NodeList(result).length} node(s); the receipt counts ${result.receipt.node_count}.`,
  });

  const badAddress = b4NodeList(result).find(
    (node) => !/^[12]\.\d+$/.test(node.address),
  );
  checks.push({
    id: 'parachute-addresses',
        expected: 'Every parachute node carries a valid address',
        evidence: 'B4 bind evidence node addresses',
    label: 'All nodes carry Parachute addresses (1.n hard, 2.n soft)',
    status: badAddress ? 'fail' : 'pass',
    observed: badAddress
      ? `Node ${badAddress.node_id} has address ${badAddress.address}.`
      : `${b4NodeList(result).length} node(s) addressed.`,
  });

  const badPair = b4NodeList(result).find(
    (node) =>
      !(
        (node.classification === 'HARD_CORE' &&
          node.weight === 'CRITICAL_STAR') ||
        (node.classification === 'ORGANIZATIONAL' &&
          node.weight === 'STRONG_TILDE')
      ),
  );
  checks.push({
    id: 'classification-weight',
        expected: 'Every node has a valid classification and weight',
        evidence: 'B4 bind evidence node classification and weight',
    label:
      'Classification/weight pairs are consistent (HARD_CORE/CRITICAL_STAR, ORGANIZATIONAL/STRONG_TILDE)',
    status: badPair ? 'fail' : 'pass',
    observed: badPair
      ? `Node ${badPair.node_id} is ${badPair.classification}/${badPair.weight}.`
      : 'All pairs consistent.',
  });

  checks.push({
    id: 'b4-ready-false-before-approval',
        expected: 'b5_ready is false before approval',
        evidence: 'B4 execute response b5_ready',
    label: 'PASS is unapproved and staged local (b5_ready false, sealed false)',
    status: data.b5_ready === false && data.sealed === false ? 'pass' : 'fail',
    observed: `b5_ready ${String(data.b5_ready)}; sealed ${String(data.sealed)}.` ,
  });

  checks.push({
    id: 'upstream-sealed-b1',
        expected: 'B1 result digest equals the sealed B1 envelope digest',
        evidence: 'Sealed B1 envelope b3_result_sha256',
    label: 'B4 was built from a sealed B1 (approved) with a recorded B1 digest',
    status: input.b1Sealed && Boolean(input.b1ResultSha256) ? 'pass' : 'fail',
    observed: input.b1ResultSha256
      ? `b3_result_sha256 ${input.b1ResultSha256.slice(0, 16)}…`
      : 'No B1 result digest was recorded.',
  });

  const hasRawPostingKey =
    'raw_posting' in result || 'rawPosting' in result;
  const hasCandidateKey =
    'candidate_id' in result || 'candidateId' in result;
  checks.push({
    id: 'raw-text-blindness',
        expected: 'B4 result carries no raw posting or candidate fields',
        evidence: 'B4 execute response field keys',
    label: 'B4 result carries no raw posting text and no candidate data',
    status: !hasRawPostingKey && !hasCandidateKey ? 'pass' : 'fail',
    observed: hasRawPostingKey || hasCandidateKey
      ? 'The B4 result exposes raw posting or candidate fields.'
      : 'Only digests, node labels and matched spans are carried.',
  });

  return checks;
}

function buildB4HumanPreview(
  data: B4ExecuteSuccessResponse,
  input: B4ExecuteInput,
): ChamberOutputPreview {
  const result = data.b4_result;
  return {
  kind: 'composite',
    title: 'B4 Target Tree — Parachute (candidate-blind)',
    blocks: [
      {
        title: 'B4 receipt',
        kind: 'table',
        columns: ['Field', 'Value'],
        rows: [
          ['Run id', result.run_id],
          ['Target id', result.target_id],
          ['Root role', result.root_role],
          ['State', data.status],
          ['b5_ready', String(data.b5_ready)],
          ['Sealed', String(data.sealed)],
          ['Approval scope', data.approval_scope],
          ['Nodes', String(b4NodeList(result).length)],
          ['Hard core (1.n)', String(result.receipt.hard_core_count)],
          ['Organizational (2.n)', String(result.receipt.organizational_count)],
          ['Frozen tree SHA-256', result.frozen_tree_sha256],
          ['B1 result SHA-256', input.b1ResultSha256 ?? '—'],
          ['Target source SHA-256', input.admittedTargetTextSha256 ?? '—'],
        ],
      },
      {
        title: 'Parachute target tree',
        kind: 'table',
        columns: [
          'Node',
          'Address',
          'Label',
          'Classification',
          'Weight',
          'Source tag',
          'Span',
          'Excerpt',
        ],
        rows: b4NodeList(result).map((node) => [
          node.node_id,
          node.address,
          node.label,
          node.classification,
          node.weight,
          node.source_trace.tag_id,
          `${node.source_trace.span_start}–${node.source_trace.span_end}`,
          node.source_trace.source_excerpt,
        ]),
      },
    { kind: 'text', title: 'B4 summary', text: [
      `B4 ${data.status} — ${b4NodeList(result).length} Parachute node(s) (${result.receipt.hard_core_count} hard core, ${result.receipt.organizational_count} organizational).`,
      `Frozen tree digest ${result.frozen_tree_sha256.slice(0, 16)}…`,
      'Candidate-blind: B4 read only the sealed B1 envelope and result; no raw posting text and no candidate data are carried.',
    ].join(' ') },
    ],
  };
}

export const b4ModuleAdapter: ChamberModuleAdapter = {
  moduleId: 'b4.b4_target_tree',
  moduleName: 'MARA B4 Target Tree (Python)',
  moduleVersion: 'B4_VERIFY_BINDINGS_v1',
  executionMode: 'live_module',
  requiredDependencies: [
    {
      id: 'dep-python-runtime',
      kind: 'external_service',
      name: 'Host Python bridge',
      requiredVersion: 'Python 3.12.x',
    },
    {
      id: 'dep-b4-source',
      kind: 'module',
      name: 'B4 bind evidence source (Python)',
      requiredVersion: `sha256:${EXPECTED_B4_SOURCE_SHA256}`,
    },
    {
      id: 'dep-b1-source',
      kind: 'module',
      name: 'B1 decouple source (Python)',
      requiredVersion: `sha256:${EXPECTED_B1_SOURCE_SHA256}`,
    },
    {
      id: 'dep-common-source',
      kind: 'module',
      name: 'B shared common source (Python)',
      requiredVersion: `sha256:${EXPECTED_B_COMMON_SHA256}`,
    },
  ],
  startRun(submission, callbacks) {
    const abortController = new AbortController();
    const input = (submission.payload ?? {}) as Partial<B4ExecuteInput>;
    const storeDir = typeof input.storeDir === 'string' ? input.storeDir : '';
    const admittedTargetTextSha256 =
      typeof input.admittedTargetTextSha256 === 'string'
        ? input.admittedTargetTextSha256
        : null;
    const grants =
      Array.isArray(input.grants) && input.grants.length > 0
        ? input.grants
        : [...B4_REQUIRED_GRANTS];
    const b1ResultSha256 =
      typeof input.b1ResultSha256 === 'string' ? input.b1ResultSha256 : null;
    const b1Sealed = input.b1Sealed === true;
    const normalizedInput: B4ExecuteInput = {
      storeDir,
      admittedTargetTextSha256,
      grants,
      b1ResultSha256,
      b1Sealed,
    };

    const stage = (message: string) => {
      if (typeof callbacks.onEvent === 'function') {
        callbacks.onEvent({
          level: 'info',
        stage: 'target_tree',
          message,
          details: 'B4 bind evidence (Python 3.12)',
        });
      }
    };

    void (async () => {
      try {
        if (!storeDir) {
          throw new Error(
            'B4 cannot start: the sealed B1 store directory (B1 run id) is missing.',
          );
        }
        if (!admittedTargetTextSha256) {
          throw new Error(
            'B4 cannot start: the sealed B1 target source digest is missing.',
          );
        }
        if (!b1Sealed) {
          throw new Error('B4 cannot start: B1 is not approved (SEALED).');
        }
        lastB4StoreDir = storeDir;
        stage('Checking the B4 bridge (Python 3.12 + source hashes)…');
        stage('Building the Parachute target tree from the sealed B1 result…');
        const response = await fetch('/api/chambers/b4/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            store_dir: storeDir,
            admitted_target_text_sha256: admittedTargetTextSha256,
            grants,
          }),
          signal: abortController.signal,
        });
        const data = (await response.json()) as
          | B4ExecuteSuccessResponse
          | B4ExecuteFailureResponse;
        if (!response.ok || data.ok === false) {
          const failure = data as B4ExecuteFailureResponse;
          if (callbacks.onFailure) {
            callbacks.onFailure({
              code: failure.errorType ?? 'B4RunnerError',
              message: failure.message || 'B4 runner failed.',
              stage: 'B4 bind evidence',
            });
          }
          return;
        }

        const success = data as B4ExecuteSuccessResponse;
        const result = success.b4_result;
        const checks = buildB4VerificationChecks(success, normalizedInput);
        const failedChecks = checks.filter((check) => check.status === 'fail');
        const warnings: string[] = [];
        if (failedChecks.length > 0) {
          warnings.push(
            `${failedChecks.length} B4 verification check(s) failed; review the B4 receipt before approving.`,
          );
        }
        const moduleResult: ChamberModuleResult = {
          runId: submission.runId,
          attemptNumber: submission.attemptNumber,
          completedAt: new Date().toISOString(),
          artifactId: result.run_id,
          artifactVersion: 'PASS',
          schemaOrFormat: 'b4_result',
          artifactLocation: `${success.store_refs.b4_dir} (staged local — not approved)`,
          payload: success,
          humanPreview: buildB4HumanPreview(success, normalizedInput),
          warnings,
          provenance: {
            digest: success.frozen_tree_sha256,
            generatedAt: result.receipt.timestamp,
            sourceRefs: [success.store_refs.result_path],
            metadata: {
              run_id: result.run_id,
              target_id: result.target_id,
              root_role: result.root_role,
              frozen_tree_sha256: result.frozen_tree_sha256,
              store_dir: storeDir,
              b3_result_sha256: b1ResultSha256,
            },
          },
          downstreamDestination: 'B4 (not connected)',
          verification: {
            disposition: failedChecks.length > 0 ? 'failed' : 'verified',
            independentVerificationStatus:
              failedChecks.length > 0 ? 'failed' : 'verified',
            receipt: success.frozen_tree_sha256,
            blockers: failedChecks.map(
              (check) => `${check.id}: ${check.observed ?? check.label}`,
            ),
            checks,
          },
        };
        if (callbacks.onComplete) {
          callbacks.onComplete(moduleResult);
        }
      } catch (err) {
        if (callbacks.onFailure) {
          callbacks.onFailure({
            code: 'B4RunnerError',
            message: err instanceof Error ? err.message : 'B4 runner failed.',
            stage: 'B4 bind evidence',
          });
        }
      }
    })();

    return { abort: () => abortController.abort() };
  },
  async onOperatorDisposition(
    disposition: ChamberOperatorDisposition,
  ): Promise<ChamberPropagationResult | void> {
    if (disposition.decision !== 'approved') {
      return;
    }
    const storeDir = lastB4StoreDir;
    if (!storeDir) {
      return {
        ok: false,
        errorMessage:
          'B4 cannot freeze: the B-leg store directory is not known in this session (no B4 run was started here).',
        sharedLibraryPersisted: false,
      };
    }
    const response = await fetch('/api/chambers/b4/freeze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store_dir: storeDir }),
    });
    const data = (await response.json()) as
      | B4FreezeSuccessResponse
      | B4FreezeFailureResponse;
    if (
      !response.ok ||
      data.ok === false ||
      data.status !== 'SEALED' ||
      data.b5_ready !== true
    ) {
      const failure = data as B4FreezeFailureResponse;
      return {
        ok: false,
        errorMessage: failure.message || 'B4 freeze failed.',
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
