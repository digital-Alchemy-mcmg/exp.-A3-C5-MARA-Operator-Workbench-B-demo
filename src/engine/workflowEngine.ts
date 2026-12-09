import { CHAMBER_DEFINITIONS, FLOW_DEFINITIONS } from '../data/workflowStructure';
import { buildChamberInputSubmission } from './moduleRegistry';
import {
  A3ServerStatus,
  AdmittedPosting,
  B1DecoupleDraft,
  B1ServerStatus,
  B2ServerStatus,
  ChamberAttemptRecord,
  ChamberEgressSnapshot,
  ChamberExecutionEvent,
  ChamberExecutionFailure,
  ChamberExecutionMode,
  ChamberId,
  ChamberInputSubmission,
  ChamberModuleAdapter,
  ChamberModuleResult,
  ChamberProcessingSnapshot,
  ChamberProgressInfo,
  ChamberPropagationResult,
  ChamberRuntime,
  ChamberStatus,
  ChamberVerificationReport,
  EntryMode,
  FlowId,
  InspectionTab,
  ManualJobIngressDraft,
  PostingIntakeDraft,
  ScoutSearchCriteria,
  VoyantProbeResult,
  WorkflowState,
} from '../types/mara';

export const ALL_CHAMBER_IDS: ChamberId[] = [
  'A1', 'A2', 'A3', 'A4', 'A5',
  'B1', 'B2', 'B3', 'B4', 'B5',
  'C1', 'C2', 'C3', 'C4', 'C5',
];

function formatUtcTimestamp(date: Date = new Date()): string {
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} UTC`;
}

function makeEmptyProcessingSnapshot(): ChamberProcessingSnapshot {
  return {
    moduleId: null,
    moduleName: null,
    moduleVersion: null,
    runId: null,
    attemptNumber: 0,
    currentStage: null,
    startedAtIso: null,
    startedAtLabel: null,
    completedAtIso: null,
    completedAtLabel: null,
    elapsedMs: null,
    events: [],
    progress: null,
    warnings: [],
  };
}

function makeChamberRuntime(id: ChamberId, status: ChamberStatus): ChamberRuntime {
  return {
    id,
    status,
    executionMode: 'unconnected',
    activeRunId: null,
    moduleExecuted: false,
    runCount: 0,
    usedCorrectedInput: false,
    hasLocalPayload: false,
    rejectionReason: '',
    rejectionHistory: [],
    approvedVersion: status === 'bypassed' ? 'Operator-supplied' : null,
    approvalDisposition: status === 'bypassed' ? 'bypassed' : 'pending',
    checkInStatus: status === 'bypassed' ? 'bypassed' : 'not_checked_in',
    lastError: null,
    ingress: null,
    processing: makeEmptyProcessingSnapshot(),
    egress: null,
    verification: null,
    attemptHistory: [],
  };
}

export function createInitialState(entryMode: EntryMode = 'supplied_job'): WorkflowState {
  const chambers = {} as Record<ChamberId, ChamberRuntime>;
  for (const id of ALL_CHAMBER_IDS) {
    if (entryMode === 'scout' && (id === 'A1' || id === 'A2')) {
      chambers[id] = makeChamberRuntime(id, 'bypassed');
    } else if (entryMode === 'scout' && id === 'A3') {
      chambers[id] = makeChamberRuntime(id, 'ready');
    } else if (entryMode === 'supplied_job' && id === 'B1') {
      chambers[id] = makeChamberRuntime(id, 'ready');
    } else {
      chambers[id] = makeChamberRuntime(id, 'waiting');
    }
  }

  const isSupplied = entryMode === 'supplied_job';

  return {
    entryMode,
    expandedFlow: isSupplied ? 'B' : 'A',
    selectedChamberByFlow: {
      A: 'A3',
      B: 'B1',
      C: 'C1',
    },
    activeTab: 'work',
    chambers,
    postingDraft: {
      title: '',
      organization: '',
      location: '',
      compensation: '',
      postingText: '',
    },
    admittedPosting: null,
    scoutCriteria: {
      socCode: '',
      socAlternative: '',
      naicsCode: '',
      naicsAlternative: '',
      zipCode: '',
      maxMiles: '20',
      minRun: '5',
      maxRun: '15',
      antiPattern: '',
      collectAllCriteriaForAntiPattern: false,
      diskId: 'DISK-RUN1',
      cartridgeId: 'CART-RUN1',
      payloadId: 'PAY-RUN1',
      assignedAgentId: '',
    },
    manualJobIngressDraft: {
      rawPosting: '',
      company: '',
      title: '',
      location: '',
      pay: '',
      sourceUrl: '',
      runId: '',
    },
    a3ServerStatus: null,
    b1DecoupleDraft: {
      rawPosting: '',
      runId: '',
      targetId: '',
      candidateId: null,
      requirementsTaxonomy: [],
      lineage: 'direct',
    },
    b1ServerStatus: null,
    b2ServerStatus: null,
    voyant: {
      url: '',
      status: 'unverified',
      checkedAt: null,
      corpusLabel: null,
      documentCount: null,
    },
    disapproveDraft: '',
    isDisapproveOpen: false,
    workbook: {
      connectionStatus: 'disconnected',
      currentGate: isSupplied ? 'B1' : 'A3',
      approvedInputVersion: 'None',
      runnerStatus: 'Idle',
      latestApprovedCheckIn: 'None',
      controlLevers: [],
      agentOperations: [],
    },
    clockTick: 1,
  };
}

export function getActiveChamberId(state: WorkflowState): ChamberId {
  return state.selectedChamberByFlow[state.expandedFlow];
}

export function isJobAvailableForB1(state: WorkflowState): boolean {
  return (
    (state.entryMode === 'supplied_job' && state.admittedPosting !== null) ||
    state.chambers.A5.status === 'approved'
  );
}

export function hasScoutCriteria(state: WorkflowState): boolean {
  const c = state.scoutCriteria;
  return (
    c.socCode.trim().length > 0 &&
    c.naicsCode.trim().length > 0 &&
    c.zipCode.trim().length > 0
  );
}

export function hasManualJobIngress(state: WorkflowState): boolean {
  return state.manualJobIngressDraft.rawPosting.trim().length > 0;
}

export function isA3BridgeReady(state: WorkflowState): boolean {
  const s = state.a3ServerStatus;
  if (!s?.ok) return false;
  if (typeof s.runtimeCompatible === 'boolean') {
    return s.runtimeCompatible;
  }
  return Boolean(s.pythonVersion?.startsWith('Python 3.12.'));
}

export function canAdmitPosting(state: WorkflowState): boolean {
  if (state.entryMode !== 'supplied_job') return false;
  const d = state.postingDraft;
  return (
    d.title.trim().length > 0 &&
    d.organization.trim().length > 0 &&
    d.postingText.trim().length > 0
  );
}

export function canStartChamber(
  state: WorkflowState,
  chamberId: ChamberId,
  options?: { adapter?: ChamberModuleAdapter | null }
): boolean {
  const ch = state.chambers[chamberId];
  if (ch.status !== 'ready') return false;
  if (chamberId === 'A1' || chamberId === 'A2') {
    return false;
  }
  if (chamberId === 'A3') {
    return hasManualJobIngress(state) && isA3BridgeReady(state);
  }
  if (options && !options.adapter) {
    return false;
  }
  if ((chamberId === 'A4' || chamberId === 'A5') && !options?.adapter) {
    return false;
  }
  if (chamberId === 'B1') {
    return isB1DecoupleReady(state) && isB1ServerReady(state);
  }
  if (chamberId === 'B2') {
    return state.chambers.B1.status === 'approved' && isB1Sealed(state) && isB2ServerReady(state);
  }
  return true;
}

export function canRetryChamber(state: WorkflowState, chamberId: ChamberId): boolean {
  const ch = state.chambers[chamberId];
  if (ch.status === 'hung') return true;
  if (ch.status === 'rejected' && ch.rejectionReason.trim().length > 0) return true;
  if (
    state.isDisapproveOpen &&
    (ch.status === 'awaiting_approval' || ch.status === 'held' || ch.status === 'rejected') &&
    state.disapproveDraft.trim().length > 0
  ) {
    return true;
  }
  return false;
}

export function canApproveChamber(state: WorkflowState, chamberId: ChamberId): boolean {
  const ch = state.chambers[chamberId];
  if (ch.status !== 'awaiting_approval' && ch.status !== 'checkin_failed') {
    return false;
  }
  if (
    ch.verification &&
    (ch.verification.disposition === 'failed' ||
      ch.verification.disposition === 'held' ||
      ch.verification.blockers.length > 0)
  ) {
    return false;
  }
  return true;
}

export function canDisapproveChamber(state: WorkflowState, chamberId: ChamberId): boolean {
  const ch = state.chambers[chamberId];
  return ch.status === 'awaiting_approval' || ch.status === 'held' || ch.status === 'checkin_failed';
}

export function getFlowSummary(state: WorkflowState, flowId: FlowId): {
  approvedCount: number;
  totalCount: number;
  label: string;
  hasHold: boolean;
  isBypassed: boolean;
} {
  const def = FLOW_DEFINITIONS.find((f) => f.id === flowId)!;
  if (flowId === 'A' && state.entryMode === 'supplied_job' && state.admittedPosting !== null) {
    return {
      approvedCount: 0,
      totalCount: 5,
      label: 'Bypassed — operator supplied job',
      hasHold: false,
      isBypassed: true,
    };
  }

  const runtimes = def.chambers.map((id) => state.chambers[id]);
  const approvedCount = runtimes.filter((c) => c.status === 'approved').length;
  const heldChamber = runtimes.find(
    (c) => c.status === 'held' || c.status === 'hung' || c.status === 'rejected' || c.status === 'checkin_failed'
  );
  const activeChamber = runtimes.find(
    (c) => c.status === 'awaiting_approval' || c.status === 'running' || c.status === 'ready'
  );

  let label = `${approvedCount}/5 approved`;
  if (approvedCount === 5) {
    label = '5/5 approved';
  } else if (heldChamber) {
    label = `${approvedCount}/5 approved · Hold at ${heldChamber.id}`;
  } else if (activeChamber) {
    label = `${approvedCount}/5 approved · At ${activeChamber.id}`;
  }

  return {
    approvedCount,
    totalCount: 5,
    label,
    hasHold: Boolean(heldChamber),
    isBypassed: false,
  };
}

export function getStatusLabel(status: ChamberStatus): string {
  switch (status) {
    case 'waiting':
      return 'Waiting';
    case 'ready':
      return 'Ready to start';
    case 'running':
      return 'Running';
    case 'hung':
      return 'Hung — Retry enabled';
    case 'awaiting_approval':
      return 'Awaiting approval';
    case 'held':
      return 'Held — Verification defect';
    case 'rejected':
      return 'Disapproved — Local hold';
    case 'checkin_failed':
      return 'Check-in failed';
    case 'approved':
      return 'Approved';
    case 'bypassed':
      return 'Bypassed';
  }
}

export function getChamberStatusText(
  state: WorkflowState,
  chamberId: ChamberId,
  adapter?: ChamberModuleAdapter | null
): string {
  const runtime = state.chambers[chamberId];
  if (runtime.status === 'bypassed') {
    if (state.entryMode === 'scout' && (chamberId === 'A1' || chamberId === 'A2')) {
      return 'Disconnected — Replaced by Manual Job Ingress';
    }
    return 'Bypassed';
  }
  if (
    adapter === null &&
    chamberId !== 'A1' &&
    chamberId !== 'A2' &&
    chamberId !== 'A3' &&
    (runtime.status === 'waiting' || runtime.status === 'ready')
  ) {
    return 'Not connected';
  }
  if (runtime.status === 'ready') {
    if (chamberId === 'A3') {
      if (!state.a3ServerStatus) {
        return 'Checking A3 bridge';
      }
      if (!state.a3ServerStatus.ok) {
        return 'A3 bridge verification failed';
      }
      if (!hasManualJobIngress(state)) {
        return 'Awaiting manual job posting';
      }
      return 'Ready to start';
    }
    if (chamberId === 'B1') {
    if (!isB1DecoupleReady(state)) {
      return 'Awaiting B1 intake';
      }
    if (!isB1ServerReady(state)) {
      return 'Awaiting B1 bridge';
      }
      return 'Ready to start';
    }
  if (chamberId === 'B2') {
    if (state.chambers.B1.status !== 'approved') {
      return 'Awaiting B1 approval';
    }
    if (!isB2ServerReady(state)) {
      return 'Awaiting B2 bridge';
    }
    return 'Ready to start';
  }
    if (chamberId === 'A1' && !hasScoutCriteria(state)) {
      return 'Awaiting search criteria';
    }
  }
  return getStatusLabel(runtime.status);
}

export function updatePostingDraft(
  state: WorkflowState,
  patch: Partial<PostingIntakeDraft>
): WorkflowState {
  return {
    ...state,
    postingDraft: {
      ...state.postingDraft,
      ...patch,
    },
  };
}

export function admitSuppliedPosting(
  state: WorkflowState,
  now: Date = new Date()
): WorkflowState {
  if (!canAdmitPosting(state)) return state;

  const d = state.postingDraft;
  const timestamp = formatUtcTimestamp(now);
  const datePart = now.toISOString().slice(2, 10).replace(/-/g, '');
  const seq = String(state.clockTick).padStart(2, '0');
  const jobId = `JOB-${datePart}-${seq}`;

  const lines = d.postingText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const admittedPosting: AdmittedPosting = {
    jobId,
    title: d.title.trim(),
    organization: d.organization.trim(),
    location: d.location.trim(),
    compensation: d.compensation.trim(),
    admittedAt: `${now.toISOString().slice(0, 10)} ${timestamp}`,
    segments: lines.map((line, index) => ({
      id: `seg-${index + 1}`,
      section: 'Submitted posting',
      text: line,
    })),
  };

  const updatedChambers = { ...state.chambers };
  for (const id of FLOW_DEFINITIONS[0].chambers) {
    updatedChambers[id] = makeChamberRuntime(id, 'bypassed');
  }
  updatedChambers.B1 = makeChamberRuntime('B1', 'ready');

  return {
    ...state,
    clockTick: state.clockTick + 1,
    chambers: updatedChambers,
    admittedPosting,
    postingDraft: {
      title: '',
      organization: '',
      location: '',
      compensation: '',
      postingText: '',
    },
    workbook: {
      ...state.workbook,
      currentGate: 'B1',
      approvedInputVersion: `${jobId} (Supplied)`,
      latestApprovedCheckIn: `Admitted ${jobId} -> B1 at ${timestamp}`,
      controlLevers: [
        {
          id: `CL-${state.clockTick}`,
          timestamp,
          chamberId: 'B1',
          action: `Admitted supplied posting ${jobId}`,
          gateStatus: state.voyant.status === 'reachable' ? 'B1 ready to start' : 'B1 awaiting corpus check',
          version: jobId,
        },
        ...state.workbook.controlLevers,
      ],
      agentOperations: [
        {
          id: `AO-${state.clockTick}`,
          timestamp,
          chamberId: 'B1',
          runner: 'operator-intake',
          receipt: `Posting ${jobId} staged for B1`,
          payloadLocation: 'Local inspection area',
        },
        ...state.workbook.agentOperations,
      ],
    },
  };
}

export function updateScoutCriteria(
  state: WorkflowState,
  patch: Partial<ScoutSearchCriteria>
): WorkflowState {
  return {
    ...state,
    scoutCriteria: {
      ...state.scoutCriteria,
      ...patch,
    },
  };
}

export function updateManualJobIngressDraft(
  state: WorkflowState,
  patch: Partial<ManualJobIngressDraft>
): WorkflowState {
  return {
    ...state,
    manualJobIngressDraft: {
      ...state.manualJobIngressDraft,
      ...patch,
    },
  };
}

export function setA3ServerStatus(
  state: WorkflowState,
  status: A3ServerStatus | null
): WorkflowState {
  return {
    ...state,
    a3ServerStatus: status,
  };
}
export function updateB1DecoupleDraft(
  state: WorkflowState,
  draft: B1DecoupleDraft,
): WorkflowState {
  return {
    ...state,
    b1DecoupleDraft: draft,
  };
}

export function setB1ServerStatus(
  state: WorkflowState,
  status: B1ServerStatus | null,
): WorkflowState {
  return {
    ...state,
    b1ServerStatus: status,
  };
}

export function isB1DecoupleReady(state: WorkflowState): boolean {
  const draft = state.b1DecoupleDraft;
  if (!draft) {
    return false;
  }
  if (!draft.rawPosting.trim()) {
    return false;
  }
  if (!draft.runId.trim() || !draft.targetId.trim()) {
    return false;
  }
  const valid = draft.requirementsTaxonomy.filter(
    (item) =>
      item.label.trim() !== '' &&
      (item.classification === 'HARD_REQUIREMENT' ||
        item.classification === 'SOFT_REQUIREMENT'),
  );
  return valid.length >= 1;
}

export function isB1ServerReady(state: WorkflowState): boolean {
  const status = state.b1ServerStatus;
  return Boolean(
    status &&
      status.ok &&
      status.runtimeCompatible &&
      status.sourceIntegrity.commonScriptMatched &&
      status.sourceIntegrity.b1ScriptMatched,
  );
}

export function isB1Sealed(state: WorkflowState): boolean {
  return state.chambers.B1.status === 'approved';
}
export function setB2ServerStatus(
  state: WorkflowState,
  status: B2ServerStatus | null,
): WorkflowState {
  return {
    ...state,
    b2ServerStatus: status,
  };
}

export function isB2ServerReady(state: WorkflowState): boolean {
  const status = state.b2ServerStatus;
  return Boolean(
    status &&
      status.ok &&
      status.modulePresent &&
      status.runtimeCompatible &&
      status.sourceIntegrity.commonScriptMatched &&
      status.sourceIntegrity.b1ScriptMatched &&
      status.sourceIntegrity.b2ScriptMatched,
  );
}

export function isB2Sealed(state: WorkflowState): boolean {
  return state.chambers.B2.status === 'approved';
}

export function setVoyantUrl(state: WorkflowState, url: string): WorkflowState {
  return {
    ...state,
    voyant: {
      ...state.voyant,
      url,
      status: 'unverified',
      checkedAt: null,
      corpusLabel: null,
      documentCount: null,
    },
  };
}

export function isValidVoyantUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed);
}

export function beginVoyantPing(state: WorkflowState): WorkflowState {
  return {
    ...state,
    voyant: {
      ...state.voyant,
      status: 'checking',
      checkedAt: null,
      corpusLabel: null,
      documentCount: null,
    },
  };
}

export function applyVoyantProbeResult(
  state: WorkflowState,
  probe: VoyantProbeResult,
  now: Date = new Date()
): WorkflowState {
  const trimmed = state.voyant.url.trim();
  const timestamp = formatUtcTimestamp(now);

  if (!probe.reachable) {
    return {
      ...state,
      clockTick: state.clockTick + 1,
      voyant: {
        url: trimmed,
        status: 'unreachable',
        checkedAt: timestamp,
        corpusLabel: null,
        documentCount: null,
      },
    };
  }

  return {
    ...state,
    clockTick: state.clockTick + 1,
    voyant: {
      url: trimmed,
      status: 'reachable',
      checkedAt: timestamp,
      corpusLabel: probe.corpusLabel,
      documentCount: probe.documentCount,
    },
    workbook: {
      ...state.workbook,
      controlLevers: [
        {
          id: `CL-${state.clockTick}`,
          timestamp,
          chamberId: 'B1',
          action: 'Voyant corpus verified Reachable',
          gateStatus: isJobAvailableForB1(state) ? 'B1 ready to start' : 'B1 awaiting posting',
          version: state.workbook.approvedInputVersion,
        },
        ...state.workbook.controlLevers,
      ],
    },
  };
}

export function selectFlow(state: WorkflowState, flowId: FlowId): WorkflowState {
  return {
    ...state,
    expandedFlow: flowId,
    isDisapproveOpen: false,
    disapproveDraft: '',
  };
}

export function selectChamber(state: WorkflowState, chamberId: ChamberId): WorkflowState {
  const flow = CHAMBER_DEFINITIONS[chamberId].flow;
  return {
    ...state,
    expandedFlow: flow,
    selectedChamberByFlow: {
      ...state.selectedChamberByFlow,
      [flow]: chamberId,
    },
    activeTab: 'work',
    isDisapproveOpen: false,
    disapproveDraft: state.chambers[chamberId].rejectionReason,
  };
}

export function setInspectionTab(state: WorkflowState, tab: InspectionTab): WorkflowState {
  return { ...state, activeTab: tab };
}

export interface BeginChamberRunOptions {
  isRetry?: boolean;
  moduleMeta?: {
    moduleId: string;
    moduleName: string;
    moduleVersion: string;
    executionMode: Exclude<ChamberExecutionMode, 'unconnected'>;
  } | null;
  submission?: ChamberInputSubmission | null;
}

export function beginChamberRun(
  state: WorkflowState,
  chamberId: ChamberId,
  options?: BeginChamberRunOptions,
  now: Date = new Date()
): WorkflowState {
  const isRetry = Boolean(options?.isRetry);
  const current = state.chambers[chamberId];
  if (!isRetry && !canStartChamber(state, chamberId)) {
    return state;
  }
  if (isRetry && !canRetryChamber(state, chamberId)) {
    return state;
  }

  const timestamp = formatUtcTimestamp(now);
  const startedAtIso = now.toISOString();
  const attemptNumber = current.runCount + 1;
  const runId = `${chamberId}-RUN-${String(attemptNumber).padStart(2, '0')}`;
  const executionMode: ChamberExecutionMode = options?.moduleMeta?.executionMode ?? 'unconnected';

  const nextUsedCorrected =
    chamberId === 'B4' && isRetry && current.status === 'rejected'
      ? true
      : current.usedCorrectedInput;

  const def = CHAMBER_DEFINITIONS[chamberId];
  const submission =
    options?.submission ??
    buildChamberInputSubmission(state, chamberId, {
      runId,
      attemptNumber,
    });

  const priorHistory: ChamberAttemptRecord[] = current.attemptHistory.map((item) =>
    item.operatorDisposition === 'pending'
      ? { ...item, operatorDisposition: 'superseded' }
      : item
  );

  const newAttempt: ChamberAttemptRecord = {
    runId,
    attemptNumber,
    executionMode,
    moduleId: options?.moduleMeta?.moduleId ?? null,
    moduleVersion: options?.moduleMeta?.moduleVersion ?? null,
    status: 'running',
    startedAtIso,
    startedAtLabel: timestamp,
    completedAtIso: null,
    completedAtLabel: null,
    elapsedMs: null,
    hasReturnedPayload: false,
    artifactId: null,
    artifactVersion: null,
    verificationDisposition: null,
    operatorDisposition: 'pending',
    rejectionReason: null,
    error: null,
    isRetry,
  };

  const runnerLabel = options?.moduleMeta
    ? `${options.moduleMeta.moduleId}@${options.moduleMeta.moduleVersion}`
    : 'unconnected';

  const agentReceipt = options?.moduleMeta
    ? isRetry
      ? `Retry dispatched (${runId})`
      : `Runner dispatched (${runId})`
    : isRetry
    ? `Retry initiated — no module connected (${runId})`
    : `Start initiated — no module connected (${runId})`;

  return {
    ...state,
    clockTick: state.clockTick + 1,
    isDisapproveOpen: false,
    disapproveDraft: isRetry ? '' : state.disapproveDraft,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        status: 'running',
        executionMode,
        activeRunId: runId,
        moduleExecuted: false,
        runCount: attemptNumber,
        usedCorrectedInput: nextUsedCorrected,
        hasLocalPayload: false,
        approvalDisposition: 'pending',
        checkInStatus: 'not_checked_in',
        lastError: null,
        ingress: {
          source: submission.source,
          version: submission.version,
          payload: submission.payload,
          requiredFields: submission.requiredFields,
          optionalFields: submission.optionalFields,
          upstreamReferences: submission.upstreamReferences,
          validationResults: submission.validationResults,
          receivedAt: timestamp,
        },
        processing: {
          moduleId: options?.moduleMeta?.moduleId ?? null,
          moduleName: options?.moduleMeta?.moduleName ?? null,
          moduleVersion: options?.moduleMeta?.moduleVersion ?? null,
          runId,
          attemptNumber,
          currentStage: null,
          startedAtIso,
          startedAtLabel: timestamp,
          completedAtIso: null,
          completedAtLabel: null,
          elapsedMs: null,
          events: [],
          progress: null,
          warnings: [],
        },
        egress: null,
        verification: null,
        attemptHistory: [...priorHistory, newAttempt],
      },
    },
    workbook: {
      ...state.workbook,
      runnerStatus: options?.moduleMeta
        ? `Running ${chamberId} (${runId})`
        : `No module connected for ${chamberId}`,
      controlLevers: [
        {
          id: `CL-${state.clockTick}`,
          timestamp,
          chamberId,
          action: isRetry
            ? `Operator triggered Retry on ${chamberId} (${runId})`
            : `Checked out ${def.inputLabel} -> Start ${chamberId} (${runId})`,
          gateStatus: options?.moduleMeta
            ? `${chamberId} dispatched (awaiting inspection)`
            : `${chamberId} unconnected`,
          version: state.workbook.approvedInputVersion,
        },
        ...state.workbook.controlLevers,
      ],
      agentOperations: [
        {
          id: `AO-${state.clockTick}`,
          timestamp,
          chamberId,
          runner: runnerLabel,
          receipt: agentReceipt,
          payloadLocation: 'Pending',
        },
        ...state.workbook.agentOperations,
      ],
    },
  };
}

export function recordChamberExecutionEvent(
  state: WorkflowState,
  chamberId: ChamberId,
  runId: string,
  event: Omit<ChamberExecutionEvent, 'id' | 'timestamp'> & { id?: string; timestamp?: string },
  now: Date = new Date()
): WorkflowState {
  const current = state.chambers[chamberId];
  if (current.status !== 'running' || current.activeRunId !== runId) {
    return state;
  }

  const nextEvent: ChamberExecutionEvent = {
    id: event.id ?? `EVT-${state.clockTick}-${current.processing.events.length + 1}`,
    timestamp: event.timestamp ?? formatUtcTimestamp(now),
    level: event.level,
    stage: event.stage ?? null,
    message: event.message,
    details: event.details,
  };

  return {
    ...state,
    clockTick: state.clockTick + 1,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        processing: {
          ...current.processing,
          currentStage:
            event.stage !== undefined && event.stage !== null
              ? event.stage
              : current.processing.currentStage,
          events: [...current.processing.events, nextEvent],
          warnings:
            event.level === 'warning'
              ? [...current.processing.warnings, event.message]
              : current.processing.warnings,
        },
      },
    },
  };
}

export function updateChamberProgress(
  state: WorkflowState,
  chamberId: ChamberId,
  runId: string,
  progress: ChamberProgressInfo
): WorkflowState {
  const current = state.chambers[chamberId];
  if (current.status !== 'running' || current.activeRunId !== runId) {
    return state;
  }

  return {
    ...state,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        processing: {
          ...current.processing,
          currentStage:
            progress.stage !== undefined ? progress.stage : current.processing.currentStage,
          progress: { ...progress },
        },
      },
    },
  };
}

export function markChamberHung(
  state: WorkflowState,
  chamberId: ChamberId,
  errorMessage: string = 'Runner heartbeat timed out — execution hung. Retry is now enabled.',
  now: Date = new Date()
): WorkflowState {
  const current = state.chambers[chamberId];
  if (current.status !== 'running') return state;
  const timestamp = formatUtcTimestamp(now);
  const completedAtIso = now.toISOString();
  const elapsedMs = current.processing.startedAtIso
    ? Math.max(0, now.getTime() - Date.parse(current.processing.startedAtIso))
    : null;
  const runnerLabel =
    current.processing.moduleId && current.processing.moduleVersion
      ? `${current.processing.moduleId}@${current.processing.moduleVersion}`
      : 'unconnected';

  const updatedHistory = current.attemptHistory.map((item) =>
    item.runId === current.activeRunId
      ? {
          ...item,
          status: 'hung' as const,
          completedAtIso,
          completedAtLabel: timestamp,
          elapsedMs,
          error: errorMessage,
        }
      : item
  );

  return {
    ...state,
    clockTick: state.clockTick + 1,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        status: 'hung',
        lastError: errorMessage,
        processing: {
          ...current.processing,
          completedAtIso,
          completedAtLabel: timestamp,
          elapsedMs,
        },
        attemptHistory: updatedHistory,
      },
    },
    workbook: {
      ...state.workbook,
      runnerStatus: `Hung at ${chamberId}`,
      agentOperations: [
        {
          id: `AO-${state.clockTick}`,
          timestamp,
          chamberId,
          runner: runnerLabel,
          receipt: 'Dispatch stalled (heartbeat timeout)',
          payloadLocation: 'Pending',
        },
        ...state.workbook.agentOperations,
      ],
    },
  };
}

export function failChamberRun(
  state: WorkflowState,
  chamberId: ChamberId,
  failure: ChamberExecutionFailure,
  runId?: string,
  now: Date = new Date()
): WorkflowState {
  const current = state.chambers[chamberId];
  if (current.status !== 'running') return state;
  if (runId && current.activeRunId !== runId) return state;

  const timestamp = formatUtcTimestamp(now);
  const completedAtIso = failure.occurredAt ?? now.toISOString();
  const elapsedMs = current.processing.startedAtIso
    ? Math.max(0, Date.parse(completedAtIso) - Date.parse(current.processing.startedAtIso))
    : null;
  const nextStatus: ChamberStatus = failure.retryable === false ? 'held' : 'hung';
  const runnerLabel =
    current.processing.moduleId && current.processing.moduleVersion
      ? `${current.processing.moduleId}@${current.processing.moduleVersion}`
      : 'unconnected';

  const errorEvent: ChamberExecutionEvent = {
    id: `EVT-ERR-${state.clockTick}`,
    timestamp,
    level: 'error',
    stage: failure.stage ?? current.processing.currentStage,
    message: failure.message,
    details: failure.details,
  };

  const updatedHistory = current.attemptHistory.map((item) =>
    item.runId === current.activeRunId
      ? {
          ...item,
          status: nextStatus,
          completedAtIso,
          completedAtLabel: timestamp,
          elapsedMs,
          error: failure.message,
        }
      : item
  );

  return {
    ...state,
    clockTick: state.clockTick + 1,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        status: nextStatus,
        lastError: failure.message,
        processing: {
          ...current.processing,
          currentStage: failure.stage ?? current.processing.currentStage,
          completedAtIso,
          completedAtLabel: timestamp,
          elapsedMs,
          events: [...current.processing.events, errorEvent],
        },
        attemptHistory: updatedHistory,
      },
    },
    workbook: {
      ...state.workbook,
      runnerStatus: nextStatus === 'hung' ? `Hung at ${chamberId}` : `Failed at ${chamberId}`,
      agentOperations: [
        {
          id: `AO-${state.clockTick}`,
          timestamp,
          chamberId,
          runner: runnerLabel,
          receipt: `Execution failed: ${failure.message}`,
          payloadLocation: 'Pending',
        },
        ...state.workbook.agentOperations,
      ],
    },
  };
}

export interface CompleteChamberRunOptions {
  heldReason?: string;
  result?: ChamberModuleResult;
  unconnected?: boolean;
  runId?: string;
}

function getDefaultDownstreamDestination(chamberId: ChamberId): string {
  const idx = ALL_CHAMBER_IDS.indexOf(chamberId);
  if (idx >= 0 && idx < ALL_CHAMBER_IDS.length - 1) {
    const nextId = ALL_CHAMBER_IDS[idx + 1];
    return `${nextId} ${CHAMBER_DEFINITIONS[nextId].name}`;
  }
  return 'Final release package';
}

export function completeChamberRun(
  state: WorkflowState,
  chamberId: ChamberId,
  options?: CompleteChamberRunOptions,
  now: Date = new Date()
): WorkflowState {
  const current = state.chambers[chamberId];
  if (current.status !== 'running') {
    return state;
  }
  if (options?.runId && current.activeRunId !== options.runId) {
    return state;
  }

  const timestamp = formatUtcTimestamp(now);
  const completedAtIso = options?.result?.completedAt ?? now.toISOString();
  const elapsedMs = current.processing.startedAtIso
    ? Math.max(0, Date.parse(completedAtIso) - Date.parse(current.processing.startedAtIso))
    : null;

  const isExplicitUnconnected = Boolean(options?.unconnected);
  const result = options?.result;

  let verification: ChamberVerificationReport | null = current.verification;
  let egress: ChamberEgressSnapshot | null = current.egress;
  let hasLocalPayload = !isExplicitUnconnected;
  let moduleExecuted = current.executionMode !== 'unconnected';
  let mergedWarnings = [...current.processing.warnings];

  if (result) {
    moduleExecuted = true;
    const payloadExists = result.payload !== undefined && result.payload !== null;
    hasLocalPayload = payloadExists;
    egress = {
      artifactId: result.artifactId,
      artifactVersion: result.artifactVersion,
      schemaOrFormat: result.schemaOrFormat,
      payload: result.payload,
      humanPreview: result.humanPreview ?? null,
      artifactLocation:
        result.artifactLocation ??
        (payloadExists ? 'Local inspection workspace (unapproved)' : null),
      stagingStatus: payloadExists ? 'staged_local' : 'none',
      provenance: result.provenance ?? null,
      downstreamDestination:
        result.downstreamDestination ?? getDefaultDownstreamDestination(chamberId),
    };
    verification = result.verification ?? {
      disposition: 'unavailable',
      independentVerificationStatus: 'not_verified',
      receipt: null,
      blockers: [],
      checks: [],
    };
    if (result.warnings && result.warnings.length > 0) {
      mergedWarnings = [...mergedWarnings, ...result.warnings];
    }
  } else if (isExplicitUnconnected) {
    moduleExecuted = false;
    hasLocalPayload = false;
    egress = null;
    verification = null;
  }

  const verificationBlocksApproval =
    Boolean(verification) &&
    (verification!.disposition === 'held' ||
      verification!.disposition === 'failed' ||
      verification!.blockers.length > 0);

  const isHeld = Boolean(options?.heldReason) || verificationBlocksApproval;
  const nextStatus: ChamberStatus = isHeld ? 'held' : 'awaiting_approval';
  const nextError =
    options?.heldReason ??
    (verificationBlocksApproval && verification?.blockers[0]
      ? verification.blockers[0]
      : verificationBlocksApproval
      ? `Verification ${verification?.disposition ?? 'held'} — operator cannot approve until resolved.`
      : null);

  const runnerLabel =
    current.processing.moduleId && current.processing.moduleVersion
      ? `${current.processing.moduleId}@${current.processing.moduleVersion}`
      : 'unconnected';

  const receipt = isExplicitUnconnected
    ? 'No module connected — staged without computational output'
    : isHeld
    ? 'Execution returned with verification hold'
    : 'Execution completed — staged downstairs for inspection';

  const updatedHistory = current.attemptHistory.map((item) =>
    item.runId === current.activeRunId
      ? {
          ...item,
          status: nextStatus,
          completedAtIso,
          completedAtLabel: timestamp,
          elapsedMs,
          hasReturnedPayload: hasLocalPayload,
          artifactId: egress?.artifactId ?? null,
          artifactVersion: egress?.artifactVersion ?? null,
          verificationDisposition: verification?.disposition ?? null,
          error: nextError,
          metadata: result?.metadata,
        }
      : item
  );

  return {
    ...state,
    clockTick: state.clockTick + 1,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        status: nextStatus,
        moduleExecuted,
        hasLocalPayload,
        lastError: nextError,
        processing: {
          ...current.processing,
          completedAtIso,
          completedAtLabel: timestamp,
          elapsedMs,
          warnings: mergedWarnings,
        },
        egress,
        verification,
        attemptHistory: updatedHistory,
      },
    },
    workbook: {
      ...state.workbook,
      runnerStatus: isExplicitUnconnected
        ? `Unconnected (${chamberId} awaiting gate)`
        : isHeld
        ? `Held at ${chamberId}`
        : `Staged locally (${chamberId} awaiting inspection)`,
      agentOperations: [
        {
          id: `AO-${state.clockTick}`,
          timestamp,
          chamberId,
          runner: runnerLabel,
          receipt,
          payloadLocation: hasLocalPayload
            ? egress?.artifactLocation ?? 'Local inspection area'
            : 'Pending',
        },
        ...state.workbook.agentOperations,
      ],
    },
  };
}

export function openDisapproveBox(state: WorkflowState, chamberId: ChamberId): WorkflowState {
  if (!canDisapproveChamber(state, chamberId)) return state;
  return {
    ...state,
    isDisapproveOpen: true,
    disapproveDraft: state.chambers[chamberId].rejectionReason,
  };
}

export function updateDisapproveDraft(state: WorkflowState, text: string): WorkflowState {
  return {
    ...state,
    disapproveDraft: text,
  };
}

export function submitDisapproveReason(
  state: WorkflowState,
  chamberId: ChamberId,
  now: Date = new Date()
): WorkflowState {
  const reason = state.disapproveDraft.trim();
  if (!reason) return state;
  const current = state.chambers[chamberId];
  const timestamp = formatUtcTimestamp(now);

  const updatedHistory = current.attemptHistory.map((item) =>
    item.runId === current.activeRunId
      ? {
          ...item,
          status: 'rejected' as const,
          operatorDisposition: 'disapproved' as const,
          rejectionReason: reason,
        }
      : item
  );

  return {
    ...state,
    clockTick: state.clockTick + 1,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        status: 'rejected',
        approvalDisposition: 'disapproved',
        rejectionReason: reason,
        rejectionHistory: [
          ...current.rejectionHistory,
          { attempt: current.runCount, reason, timestamp },
        ],
        attemptHistory: updatedHistory,
      },
    },
    workbook: {
      ...state.workbook,
      runnerStatus: `Disapproved at ${chamberId} (local note)`,
      controlLevers: [
        {
          id: `CL-${state.clockTick}`,
          timestamp,
          chamberId,
          action: `Disapproved ${chamberId} (rejection note kept local)`,
          gateStatus: `${chamberId} held locally`,
          version: state.workbook.approvedInputVersion,
        },
        ...state.workbook.controlLevers,
      ],
    },
  };
}

export function retryChamberWithReason(
  state: WorkflowState,
  chamberId: ChamberId,
  options?: Omit<BeginChamberRunOptions, 'isRetry'>,
  now: Date = new Date()
): WorkflowState {
  const current = state.chambers[chamberId];
  let prepared = state;
  if (current.status !== 'hung' && current.status !== 'rejected') {
    if (state.disapproveDraft.trim().length === 0) return state;
    prepared = submitDisapproveReason(state, chamberId, now);
  }
  return beginChamberRun(prepared, chamberId, { ...options, isRetry: true }, now);
}

export function restartLeg(
  state: WorkflowState,
  flowId: FlowId,
  now: Date = new Date()
): WorkflowState {
  const flowDef = FLOW_DEFINITIONS.find((f) => f.id === flowId)!;
  const firstChamber: ChamberId = flowId === 'A' ? 'A3' : flowDef.chambers[0];
  const timestamp = formatUtcTimestamp(now);
  const updatedChambers = { ...state.chambers };

  for (const id of flowDef.chambers) {
    if (flowId === 'A' && (id === 'A1' || id === 'A2')) {
      updatedChambers[id] = makeChamberRuntime(id, 'bypassed');
    } else {
      updatedChambers[id] = makeChamberRuntime(id, id === firstChamber ? 'ready' : 'waiting');
    }
  }

  if (flowId === 'A') {
    for (const id of [...FLOW_DEFINITIONS[1].chambers, ...FLOW_DEFINITIONS[2].chambers]) {
      updatedChambers[id] = makeChamberRuntime(id, 'waiting');
    }
  } else if (flowId === 'B') {
    for (const id of FLOW_DEFINITIONS[2].chambers) {
      updatedChambers[id] = makeChamberRuntime(id, 'waiting');
    }
  }

  return {
    ...state,
    clockTick: state.clockTick + 1,
    expandedFlow: flowId,
    selectedChamberByFlow: {
      ...state.selectedChamberByFlow,
      [flowId]: firstChamber,
    },
    activeTab: 'work',
    isDisapproveOpen: false,
    disapproveDraft: '',
    chambers: updatedChambers,
    workbook: {
      ...state.workbook,
      currentGate: firstChamber,
      runnerStatus: `Leg ${flowId} restarted at ${firstChamber}`,
      controlLevers: [
        {
          id: `CL-${state.clockTick}`,
          timestamp,
          chamberId: firstChamber,
          action: `Restarted Flow ${flowId} leg -> ${firstChamber}`,
          gateStatus:
            flowId === 'B' && !isJobAvailableForB1(state)
              ? 'B1 awaiting posting'
              : `${firstChamber} awaiting check`,
          version: state.workbook.approvedInputVersion,
        },
        ...state.workbook.controlLevers,
      ],
    },
  };
}

export function failChamberCheckIn(
  state: WorkflowState,
  chamberId: ChamberId,
  errorMessage: string = 'Check-in failed. Inspected result remains on screen; retry Approve without rerunning.',
  now: Date = new Date()
): WorkflowState {
  if (!canApproveChamber(state, chamberId)) return state;
  const current = state.chambers[chamberId];
  const timestamp = formatUtcTimestamp(now);

  const updatedHistory = current.attemptHistory.map((item) =>
    item.runId === current.activeRunId
      ? {
          ...item,
          status: 'checkin_failed' as const,
          error: errorMessage,
        }
      : item
  );

  return {
    ...state,
    clockTick: state.clockTick + 1,
    chambers: {
      ...state.chambers,
      [chamberId]: {
        ...current,
        status: 'checkin_failed',
        checkInStatus: 'checkin_failed',
        lastError: errorMessage,
        attemptHistory: updatedHistory,
      },
    },
    workbook: {
      ...state.workbook,
      runnerStatus: `Check-in failed at ${chamberId}`,
      controlLevers: [
        {
          id: `CL-${state.clockTick}`,
          timestamp,
          chamberId,
          action: `Approve attempted on ${chamberId} — check-in failed`,
          gateStatus: `${chamberId} unadvanced`,
          version: state.workbook.approvedInputVersion,
        },
        ...state.workbook.controlLevers,
      ],
    },
  };
}

function toLocalApprovedArtifactLocation(location: string | null | undefined): string {
  if (!location || !location.trim()) {
    return 'Local artifact store (approved locally; shared library not connected)';
  }
  if (location.includes('(staged downstairs — not approved)')) {
    return location.replace(
      '(staged downstairs — not approved)',
      '(approved locally — shared library not connected)'
    );
  }
  if (location.includes('shared library not connected')) {
    return location;
  }
  return `${location} (approved locally — shared library not connected)`;
}

export function approveChamber(
  state: WorkflowState,
  chamberId: ChamberId,
  now: Date = new Date(),
  options?: { propagation?: ChamberPropagationResult }
): WorkflowState {
  if (!canApproveChamber(state, chamberId)) {
    return state;
  }

  const current = state.chambers[chamberId];
  const timestamp = formatUtcTimestamp(now);
  const def = CHAMBER_DEFINITIONS[chamberId];
  const propagation = options?.propagation;

  const sharedLibraryCheckInConfirmed =
    state.workbook.connectionStatus === 'connected' &&
    Boolean(propagation?.ok) &&
    propagation?.sharedLibraryPersisted === true &&
    propagation?.readBackVerified === true &&
    Boolean(propagation?.sharedLibraryReceiptId?.trim()) &&
    Boolean(propagation?.sharedLibraryLocation?.trim());

  const version =
    (sharedLibraryCheckInConfirmed ? propagation?.checkedInVersion : null) ??
    current.egress?.artifactVersion ??
    (current.usedCorrectedInput
      ? `v${current.runCount}.1-verified`
      : `v${Math.max(1, current.runCount)}.0`);

  const idx = ALL_CHAMBER_IDS.indexOf(chamberId);
  const nextChamberId =
    propagation?.propagatedTo !== undefined
      ? propagation.propagatedTo
      : idx >= 0 && idx < ALL_CHAMBER_IDS.length - 1
      ? ALL_CHAMBER_IDS[idx + 1]
      : null;

  const retainedLocalLocation = current.hasLocalPayload
    ? toLocalApprovedArtifactLocation(current.egress?.artifactLocation)
    : current.egress?.artifactLocation ?? null;

  const updatedEgress: ChamberEgressSnapshot | null = current.egress
    ? sharedLibraryCheckInConfirmed
      ? {
          ...current.egress,
          stagingStatus: 'checked_in_shared',
          artifactLocation: propagation!.sharedLibraryLocation!,
        }
      : {
          ...current.egress,
          stagingStatus: 'approved_local',
          artifactLocation: retainedLocalLocation,
        }
    : null;

  const updatedHistory = current.attemptHistory.map((item) =>
    item.runId === current.activeRunId
      ? {
          ...item,
          status: 'approved' as const,
          operatorDisposition: 'approved' as const,
          artifactVersion: updatedEgress?.artifactVersion ?? version,
        }
      : item
  );

  const updatedChambers: Record<ChamberId, ChamberRuntime> = {
    ...state.chambers,
    [chamberId]: {
      ...current,
      status: 'approved',
      approvedVersion: version,
      approvalDisposition: 'approved',
      checkInStatus: sharedLibraryCheckInConfirmed
        ? 'checked_in'
        : 'approved_local_not_checked_in',
      lastError: null,
      egress: updatedEgress,
      attemptHistory: updatedHistory,
    },
  };

  let nextExpandedFlow = state.expandedFlow;
  const nextSelected = { ...state.selectedChamberByFlow };

  if (nextChamberId) {
    const nextFlow = CHAMBER_DEFINITIONS[nextChamberId].flow;
    if (updatedChambers[nextChamberId].status === 'waiting') {
      updatedChambers[nextChamberId] = {
        ...updatedChambers[nextChamberId],
        status: 'ready',
      };
    }
    nextExpandedFlow = nextFlow;
    nextSelected[nextFlow] = nextChamberId;
  }

  const runnerLabel =
    current.processing.moduleId && current.processing.moduleVersion
      ? `${current.processing.moduleId}@${current.processing.moduleVersion}`
      : 'unconnected';

  const latestCheckIn = sharedLibraryCheckInConfirmed
    ? `${chamberId} ${def.name} (${version}) · receipt ${propagation!.sharedLibraryReceiptId} at ${timestamp}`
    : state.workbook.latestApprovedCheckIn === 'None'
    ? 'None — shared library not connected'
    : state.workbook.latestApprovedCheckIn;

  const agentReceipt = sharedLibraryCheckInConfirmed
    ? `Checked in (${version}) · receipt ${propagation!.sharedLibraryReceiptId}`
    : current.moduleExecuted
    ? `Approved locally (${version}) — shared library not connected (no check-in receipt)`
    : `Approved gate locally (${version}) — shared library not connected (no check-in receipt)`;

  const agentPayloadLocation = sharedLibraryCheckInConfirmed
    ? propagation!.sharedLibraryLocation!
    : retainedLocalLocation ?? 'Pending';

  return {
    ...state,
    clockTick: state.clockTick + 1,
    expandedFlow: nextExpandedFlow,
    selectedChamberByFlow: nextSelected,
    activeTab: 'work',
    isDisapproveOpen: false,
    disapproveDraft: '',
    chambers: updatedChambers,
    workbook: {
      ...state.workbook,
      currentGate: nextChamberId ?? chamberId,
      approvedInputVersion: current.moduleExecuted
        ? `${chamberId} ${version}`
        : `${chamberId} ${version} (no module)`,
      runnerStatus:
        nextChamberId === 'A4'
          ? 'Idle — A4 not connected'
          : nextChamberId
          ? `Idle — ${nextChamberId} ready`
          : 'Flow C released',
      latestApprovedCheckIn: latestCheckIn,
      controlLevers: [
        {
          id: `CL-${state.clockTick}`,
          timestamp,
          chamberId,
          action: sharedLibraryCheckInConfirmed
            ? `Approved & checked in ${chamberId} (${def.outputLabel})`
            : current.moduleExecuted
            ? `Approved ${chamberId} locally (shared library not connected)`
            : `Approved ${chamberId} gate locally (unconnected)`,
          gateStatus: nextChamberId ? `Advanced gate -> ${nextChamberId}` : 'C5 Released',
          version,
        },
        ...state.workbook.controlLevers,
      ],
      agentOperations: [
        {
          id: `AO-${state.clockTick}`,
          timestamp,
          chamberId,
          runner: runnerLabel,
          receipt: agentReceipt,
          payloadLocation: agentPayloadLocation,
        },
        ...state.workbook.agentOperations,
      ],
    },
  };
}
