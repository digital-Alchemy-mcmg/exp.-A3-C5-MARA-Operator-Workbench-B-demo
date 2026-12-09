import type {
  ChamberAttemptRecord,
  ChamberEgressSnapshot,
  ChamberExecutionMode,
  ChamberIngressSnapshot,
  ChamberProcessingSnapshot,
  ChamberVerificationReport,
} from './moduleBoundary';

export * from './moduleBoundary';

export type FlowId = 'A' | 'B' | 'C';

export type ChamberId =
  | 'A1' | 'A2' | 'A3' | 'A4' | 'A5'
  | 'B1' | 'B2' | 'B3' | 'B4' | 'B5'
  | 'C1' | 'C2' | 'C3' | 'C4' | 'C5';

export type EntryMode = 'supplied_job' | 'scout';

export type ChamberStatus =
  | 'waiting'
  | 'ready'
  | 'running'
  | 'hung'
  | 'awaiting_approval'
  | 'held'
  | 'rejected'
  | 'checkin_failed'
  | 'approved'
  | 'bypassed';

export type InspectionTab =
  | 'work'
  | 'ingress'
  | 'processing'
  | 'egress'
  | 'verification'
  | 'dependencies'
  | 'operational_state';

export interface ChamberDefinition {
  id: ChamberId;
  flow: FlowId;
  name: string;
  shortQuestion: string;
  inputLabel: string;
  outputLabel: string;
}

export interface FlowDefinition {
  id: FlowId;
  title: string;
  chambers: ChamberId[];
}

export interface SecondaryInspectionData {
  ingress: {
    source: string;
    version: string;
    payloadSummary: string;
    fields: Array<{ key: string; value: string }>;
  };
  processing: {
    runnerName: string;
    strategy: string;
    steps: string[];
  };
  egress: {
    targetArtifact: string;
    schema: string;
    summary: string;
  };
  verification: {
    gateRule: string;
    checks: Array<{ check: string; outcome: 'Pass' | 'Fail' | 'Pending'; detail: string }>;
  };
  dependencies: {
    upstream: string[];
    services: string[];
  };
  operationalState: {
    cloudLock: string;
    localWorkspace: string;
    retryPolicy: string;
  };
}

export interface PostingSegment {
  id: string;
  section: string;
  text: string;
  clauseId?: string;
}

export interface PostingIntakeDraft {
  title: string;
  organization: string;
  location: string;
  compensation: string;
  postingText: string;
}

export interface AdmittedPosting {
  jobId: string;
  title: string;
  organization: string;
  location: string;
  compensation: string;
  admittedAt: string;
  segments: PostingSegment[];
}

export interface ScoutSearchCriteria {
  socCode: string;
  socAlternative: string;
  naicsCode: string;
  naicsAlternative: string;
  zipCode: string;
  maxMiles: string;
  minRun: string;
  maxRun: string;
  antiPattern: string;
  collectAllCriteriaForAntiPattern: boolean;
  diskId: string;
  cartridgeId: string;
  payloadId: string;
  assignedAgentId: string;
}

export interface ManualJobIngressDraft {
  rawPosting: string;
  company: string;
  title: string;
  location: string;
  pay: string;
  sourceUrl: string;
  runId: string;
}

export interface B1RequirementDraft {
  requirement_id: string;
  label: string;
  classification: 'HARD_REQUIREMENT' | 'SOFT_REQUIREMENT';
  wording: string;
}

export interface B1DecoupleDraft {
  rawPosting: string;
  runId: string;
  targetId: string;
  candidateId: string | null;
  requirementsTaxonomy: B1RequirementDraft[];
  lineage: 'direct' | 'manual-ingress';
}

export interface A3ServerStatus {
  ok: boolean;
  modulePresent: boolean;
  pythonExecutable: string | null;
  pythonVersion: string | null;
  pythonVersionInfo?: number[] | null;
  runtimeCompatible?: boolean;
  runtimeError?: string | null;
  declaredRuntime: string;
  defaultScoutNamespaceUuidAvailable: boolean;
  defaultScoutNamespaceUuid: string | null;
  sourceIntegrity: {
    a3ScriptPath?: string;
    a3ScriptSha256: string | null;
    a3ScriptMatched: boolean;
    commonScriptPath?: string;
    commonScriptSha256: string | null;
    commonScriptMatched: boolean;
  };
  upstreamChambers: {
    A1: string;
    A2: string;
  };
  downstreamChamber: {
    A4: string;
  };
}

export interface B1ServerStatus {
  ok: boolean;
  modulePresent: boolean;
  pythonExecutable: string | null;
  pythonVersion: string | null;
  runtimeCompatible?: boolean;
  runtimeError?: string | null;
  declaredRuntime: string;
  sourceIntegrity: {
    commonScriptPath?: string;
    commonScriptSha256: string | null;
    commonScriptMatched: boolean;
    b1ScriptPath?: string;
    b1ScriptSha256: string | null;
    b1ScriptMatched: boolean;
  };
  upstreamChambers: {
    A1: string;
    A2: string;
  };
  downstreamChamber: {
    B2: string;
  };
  storeState?: unknown;
}

export interface B2ServerStatus {
  ok: boolean;
  modulePresent: boolean;
  pythonExecutable: string | null;
  pythonVersion: string | null;
  runtimeCompatible?: boolean;
  runtimeError?: string;
  declaredRuntime: string;
  sourceIntegrity: {
    commonScriptPath?: string;
    commonScriptSha256: string | null;
    commonScriptMatched: boolean;
    b1ScriptPath?: string;
    b1ScriptSha256: string | null;
    b1ScriptMatched: boolean;
    b2ScriptPath?: string;
    b2ScriptSha256: string | null;
    b2ScriptMatched: boolean;
  };
  upstreamChambers: { B1: string };
  downstreamChamber: { B3: string };
  storeState?: unknown;
  b1StoreState?: unknown;
}

export interface ChamberRuntime {
  id: ChamberId;
  status: ChamberStatus;
  executionMode: ChamberExecutionMode;
  activeRunId: string | null;
  moduleExecuted: boolean;
  runCount: number;
  usedCorrectedInput: boolean;
  hasLocalPayload: boolean;
  rejectionReason: string;
  rejectionHistory: Array<{ attempt: number; reason: string; timestamp: string }>;
  approvedVersion: string | null;
  approvalDisposition: 'pending' | 'approved' | 'disapproved' | 'bypassed';
  checkInStatus:
    | 'not_checked_in'
    | 'approved_local_not_checked_in'
    | 'checked_in'
    | 'checkin_failed'
    | 'bypassed';
  lastError: string | null;
  ingress: ChamberIngressSnapshot | null;
  processing: ChamberProcessingSnapshot;
  egress: ChamberEgressSnapshot | null;
  verification: ChamberVerificationReport | null;
  attemptHistory: ChamberAttemptRecord[];
}

export interface VoyantSessionState {
  url: string;
  status: 'unverified' | 'checking' | 'reachable' | 'unreachable';
  checkedAt: string | null;
  corpusLabel: string | null;
  documentCount: number | null;
}

export interface VoyantProbeResult {
  reachable: boolean;
  corpusLabel: string | null;
  documentCount: number | null;
  errorMessage?: string;
}

export interface WorkbookControlLeverEntry {
  id: string;
  timestamp: string;
  chamberId: ChamberId;
  action: string;
  gateStatus: string;
  version: string;
}

export interface WorkbookAgentOpEntry {
  id: string;
  timestamp: string;
  chamberId: ChamberId;
  runner: string;
  receipt: string;
  payloadLocation: string;
}

export interface CloudWorkbookState {
  connectionStatus: 'disconnected' | 'connected';
  currentGate: ChamberId;
  approvedInputVersion: string;
  runnerStatus: string;
  latestApprovedCheckIn: string;
  controlLevers: WorkbookControlLeverEntry[];
  agentOperations: WorkbookAgentOpEntry[];
}

export interface WorkflowState {
  entryMode: EntryMode;
  expandedFlow: FlowId;
  selectedChamberByFlow: Record<FlowId, ChamberId>;
  activeTab: InspectionTab;
  chambers: Record<ChamberId, ChamberRuntime>;
  postingDraft: PostingIntakeDraft;
  admittedPosting: AdmittedPosting | null;
  scoutCriteria: ScoutSearchCriteria;
  manualJobIngressDraft: ManualJobIngressDraft;
  a3ServerStatus: A3ServerStatus | null;
  b1DecoupleDraft: B1DecoupleDraft;
  b1ServerStatus: B1ServerStatus | null;
  b2ServerStatus: B2ServerStatus | null;
  voyant: VoyantSessionState;
  disapproveDraft: string;
  isDisapproveOpen: boolean;
  workbook: CloudWorkbookState;
  clockTick: number;
}
