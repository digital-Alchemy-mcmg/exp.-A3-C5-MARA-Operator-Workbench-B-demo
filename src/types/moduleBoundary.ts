import type { ChamberId, ChamberStatus, FlowId } from './mara';

export type ChamberExecutionMode = 'unconnected' | 'live_module' | 'synthetic_demo';

export interface ChamberInputField {
  key: string;
  label: string;
  required: boolean;
  present: boolean;
  value?: unknown;
}

export interface ChamberUpstreamReference {
  chamberId: ChamberId | 'operator';
  label: string;
  artifactId: string | null;
  version: string | null;
  available: boolean;
}

export interface ChamberInputValidationResult {
  field: string;
  valid: boolean;
  message: string;
}

export interface ChamberInputSubmission {
  chamberId: ChamberId;
  flowId: FlowId;
  runId: string;
  attemptNumber: number;
  executionMode: ChamberExecutionMode;
  source: string | null;
  version: string | null;
  payload: unknown;
  requiredFields: ChamberInputField[];
  optionalFields: ChamberInputField[];
  upstreamReferences: ChamberUpstreamReference[];
  validationResults: ChamberInputValidationResult[];
  rejectionNote: string | null;
}

export type ChamberExecutionEventLevel = 'info' | 'warning' | 'error';

export interface ChamberExecutionEvent {
  id: string;
  timestamp: string;
  level: ChamberExecutionEventLevel;
  stage?: string | null;
  message: string;
  details?: unknown;
}

export interface ChamberProgressInfo {
  stage?: string | null;
  percent?: number | null;
  completedUnits?: number | null;
  totalUnits?: number | null;
  message?: string | null;
}

export interface ChamberTablePreview {
  kind: 'table';
  title?: string;
  columns: string[];
  rows: Array<Record<string, unknown> | unknown[]>;
}

export interface ChamberTreeNode {
  id: string;
  label: string;
  detail?: string;
  badge?: string;
  children?: ChamberTreeNode[];
}

export interface ChamberTreePreview {
  kind: 'tree';
  title?: string;
  nodes: ChamberTreeNode[];
}

export interface ChamberGraphNode {
  id: string;
  label: string;
  group?: string;
}

export interface ChamberGraphEdge {
  from: string;
  to: string;
  label?: string;
}

export interface ChamberGraphPreview {
  kind: 'graph';
  title?: string;
  nodes: ChamberGraphNode[];
  edges: ChamberGraphEdge[];
}

export interface ChamberDocumentPreview {
  kind: 'document';
  title?: string;
  subtitle?: string;
  sections: Array<{
    heading: string;
    body: string | string[];
  }>;
}

export interface ChamberTextPreview {
  kind: 'text';
  title?: string;
  text: string;
}

export interface ChamberCompositePreview {
  kind: 'composite';
  title?: string;
  blocks: ChamberOutputPreview[];
}

export type ChamberOutputPreview =
  | ChamberTablePreview
  | ChamberTreePreview
  | ChamberGraphPreview
  | ChamberDocumentPreview
  | ChamberTextPreview
  | ChamberCompositePreview;

export interface ChamberProvenanceInfo {
  digest?: string | null;
  generatedAt?: string | null;
  sourceRefs?: string[];
  metadata?: Record<string, unknown>;
}

export type ChamberVerificationCheckStatus =
  | 'pass'
  | 'fail'
  | 'warning'
  | 'pending'
  | 'unavailable';

export interface ChamberVerificationCheck {
  id: string;
  label: string;
  expected: string | null;
  observed: string | null;
  evidence: string | null;
  status: ChamberVerificationCheckStatus;
}

export type ChamberVerificationDisposition =
  | 'verified'
  | 'failed'
  | 'held'
  | 'pending'
  | 'unavailable';

export type ChamberIndependentVerificationStatus =
  | 'verified'
  | 'not_verified'
  | 'failed'
  | 'pending'
  | 'unavailable';

export interface ChamberVerificationReport {
  disposition: ChamberVerificationDisposition;
  independentVerificationStatus: ChamberIndependentVerificationStatus;
  receipt: string | null;
  blockers: string[];
  checks: ChamberVerificationCheck[];
}

export interface ChamberModuleResult {
  runId?: string;
  attemptNumber?: number;
  completedAt?: string;
  artifactId: string | null;
  artifactVersion: string | null;
  schemaOrFormat: string | null;
  artifactLocation?: string | null;
  payload: unknown;
  humanPreview?: ChamberOutputPreview | null;
  warnings?: string[];
  provenance?: ChamberProvenanceInfo | null;
  downstreamDestination?: string | null;
  verification?: ChamberVerificationReport | null;
  metadata?: Record<string, unknown>;
}

export interface ChamberExecutionFailure {
  code?: string | null;
  message: string;
  stage?: string | null;
  retryable?: boolean;
  stalled?: boolean;
  occurredAt?: string;
  details?: unknown;
}

export interface ChamberOperatorDisposition {
  decision: 'approved' | 'disapproved';
  chamberId: ChamberId;
  runId: string | null;
  attemptNumber: number;
  decidedAt: string;
  reason?: string;
  artifactId: string | null;
  artifactVersion: string | null;
}

export interface ChamberPropagationResult {
  ok: boolean;
  checkedInVersion?: string | null;
  sharedLibraryLocation?: string | null;
  sharedLibraryPersisted?: boolean;
  readBackVerified?: boolean;
  sharedLibraryReceiptId?: string | null;
  propagatedTo?: ChamberId | null;
  errorMessage?: string;
}

export interface ChamberDependencyRequirement {
  id: string;
  kind: 'upstream_artifact' | 'module' | 'external_service';
  name: string;
  requiredVersion?: string;
}

export interface ChamberDependencyItem {
  id: string;
  kind: 'upstream_artifact' | 'module' | 'external_service';
  name: string;
  status: 'available' | 'missing' | 'disconnected' | 'incompatible' | 'unverified';
  detail: string;
}

export interface ChamberIngressSnapshot {
  source: string | null;
  version: string | null;
  payload: unknown;
  requiredFields: ChamberInputField[];
  optionalFields: ChamberInputField[];
  upstreamReferences: ChamberUpstreamReference[];
  validationResults: ChamberInputValidationResult[];
  receivedAt: string | null;
}

export interface ChamberProcessingSnapshot {
  moduleId: string | null;
  moduleName: string | null;
  moduleVersion: string | null;
  runId: string | null;
  attemptNumber: number;
  currentStage: string | null;
  startedAtIso: string | null;
  startedAtLabel: string | null;
  completedAtIso: string | null;
  completedAtLabel: string | null;
  elapsedMs: number | null;
  events: ChamberExecutionEvent[];
  progress: ChamberProgressInfo | null;
  warnings: string[];
}

export interface ChamberEgressSnapshot {
  artifactId: string | null;
  artifactVersion: string | null;
  schemaOrFormat: string | null;
  payload: unknown;
  humanPreview: ChamberOutputPreview | null;
  artifactLocation: string | null;
  stagingStatus: 'none' | 'staged_local' | 'approved_local' | 'checked_in_shared';
  provenance: ChamberProvenanceInfo | null;
  downstreamDestination: string | null;
}

export interface ChamberAttemptRecord {
  runId: string;
  attemptNumber: number;
  executionMode: ChamberExecutionMode;
  moduleId: string | null;
  moduleVersion: string | null;
  status: ChamberStatus;
  startedAtIso: string | null;
  startedAtLabel: string | null;
  completedAtIso: string | null;
  completedAtLabel: string | null;
  elapsedMs: number | null;
  hasReturnedPayload: boolean;
  artifactId: string | null;
  artifactVersion: string | null;
  verificationDisposition: ChamberVerificationDisposition | null;
  operatorDisposition: 'pending' | 'approved' | 'disapproved' | 'superseded';
  rejectionReason: string | null;
  error: string | null;
  isRetry: boolean;
  metadata?: Record<string, unknown>;
}

export interface ChamberExecutionCallbacks {
  onEvent: (event: Omit<ChamberExecutionEvent, 'id' | 'timestamp'> & { id?: string; timestamp?: string }) => void;
  onProgress: (progress: ChamberProgressInfo) => void;
  onComplete: (result: ChamberModuleResult) => void;
  onFailure: (failure: ChamberExecutionFailure) => void;
  onHung?: (reason?: string) => void;
}

export interface ChamberExecutionHandle {
  abort?: () => void;
}

export interface ChamberModuleAdapter {
  moduleId: string;
  moduleName: string;
  moduleVersion: string;
  executionMode: Exclude<ChamberExecutionMode, 'unconnected'>;
  requiredDependencies?: ChamberDependencyRequirement[];
  validateInput?: (submission: ChamberInputSubmission) => ChamberInputValidationResult[];
  startRun: (
    submission: ChamberInputSubmission,
    callbacks: ChamberExecutionCallbacks
  ) => ChamberExecutionHandle | void | Promise<ChamberExecutionHandle | void>;
  onOperatorDisposition?: (
    disposition: ChamberOperatorDisposition
  ) => ChamberPropagationResult | void | Promise<ChamberPropagationResult | void>;
}

export type ChamberModuleRegistry = Partial<Record<ChamberId, ChamberModuleAdapter>>;
