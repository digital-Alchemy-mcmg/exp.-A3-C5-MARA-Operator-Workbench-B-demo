import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { CHAMBER_DEFINITIONS } from '../../data/workflowStructure';
import {
  DEFAULT_MODULE_REGISTRY,
  buildChamberDependencies,
  buildChamberInputSubmission,
  getChamberModuleAdapter,
  resolveExecutionMode,
} from '../../engine/moduleRegistry';
import { ALL_CHAMBER_IDS, getChamberStatusText } from '../../engine/workflowEngine';
import { A3ManualSuccessResponse } from '../../modules/a3ModuleAdapter';
import {
  A3ServerStatus,
  B1ServerStatus,
  B2ServerStatus,
  ChamberExecutionMode,
  ChamberId,
  ChamberModuleAdapter,
  ChamberRuntime,
  InspectionTab,
  WorkflowState,
} from '../../types/mara';
import { PreviewBlock, formatRawPayload } from './ModuleOutputRenderer';

interface A1ServerStatus {
  modulePresent: boolean;
  manifestPresent: boolean;
  pythonExecutable: string | null;
  pythonVersion: string | null;
  declaredRuntime: string;
  sourceIntegrity: {
    a1ScriptSha256: string | null;
    a1ScriptMatched: boolean;
    commonScriptSha256: string | null;
    commonScriptMatched: boolean;
  };
}

interface B1RunnerPayload {
  status?: string;
  approval_scope?: string;
  b1_result?: {
    run_id?: string;
    target_id?: string;
    receipt?: { target_source_sha256?: string };
  } | null;
  b1_result_sha256?: string;
}

interface SecondaryTabViewsProps {
  state: WorkflowState;
  chamberId: ChamberId;
  runtime: ChamberRuntime;
  tab: Exclude<InspectionTab, 'work'>;
  adapter: ChamberModuleAdapter | null;
  onA3StatusLoaded?: (status: A3ServerStatus) => void;
  onB1StatusLoaded?: (status: B1ServerStatus) => void;
  b2ServerStatus?: B2ServerStatus | null;
  onB2StatusLoaded?: (status: B2ServerStatus) => void;
}

function formatExecutionMode(mode: ChamberExecutionMode): string {
  switch (mode) {
    case 'live_module':
      return 'Live module';
    case 'synthetic_demo':
      return 'Synthetic demonstration';
    case 'unconnected':
    default:
      return 'Unconnected (no module attached)';
  }
}

function formatDuration(elapsedMs: number | null): string {
  if (elapsedMs === null || elapsedMs === undefined) return 'Unavailable';
  if (elapsedMs < 1000) return `${elapsedMs} ms`;
  return `${(elapsedMs / 1000).toFixed(2)} s`;
}

function getDownstreamGateStatus(state: WorkflowState, chamberId: ChamberId): string {
  const idx = ALL_CHAMBER_IDS.indexOf(chamberId);
  if (idx < 0 || idx === ALL_CHAMBER_IDS.length - 1) {
    return state.chambers.C5.status === 'approved' ? 'Flow C released' : 'Awaiting C5 release';
  }
  const nextId = ALL_CHAMBER_IDS[idx + 1];
  const nextRuntime = state.chambers[nextId];
  const nextAdapter = getChamberModuleAdapter(DEFAULT_MODULE_REGISTRY, nextId);
  return `${nextId} ${CHAMBER_DEFINITIONS[nextId].name}: ${getChamberStatusText(state, nextId, nextAdapter)} (${nextRuntime.status})`;
}

export function SecondaryTabViews({
  state,
  chamberId,
  runtime,
  tab,
  adapter,
  onA3StatusLoaded,
  onB1StatusLoaded,
  b2ServerStatus,
  onB2StatusLoaded,
}: SecondaryTabViewsProps) {
  const [copied, setCopied] = useState(false);
  const [a1ServerStatus, setA1ServerStatus] = useState<A1ServerStatus | null>(null);
  const [liveA3Status, setLiveA3Status] = useState<A3ServerStatus | null>(state.a3ServerStatus);
  const [liveB1Status, setLiveB1Status] = useState<B1ServerStatus | null>(state.b1ServerStatus);
  const [liveB2Status, setLiveB2Status] = useState<B2ServerStatus | null>(b2ServerStatus ?? state.b2ServerStatus);

  useEffect(() => {
    if (chamberId !== 'A1' || tab !== 'dependencies') return;
    let active = true;
    fetch('/api/chambers/a1/status')
      .then((res) => (res.ok ? (res.json() as Promise<A1ServerStatus>) : null))
      .then((data) => {
        if (active && data) {
          setA1ServerStatus(data);
        }
      })
      .catch(() => {
        // Leave null if backend probe is unavailable
      });
    return () => {
      active = false;
    };
  }, [chamberId, tab]);

  useEffect(() => {
    if (chamberId !== 'A3' || tab !== 'dependencies') return;
    let active = true;
    fetch('/api/chambers/a3/status')
      .then((res) => (res.ok ? (res.json() as Promise<A3ServerStatus>) : null))
      .then((data) => {
        if (active && data) {
          setLiveA3Status(data);
          onA3StatusLoaded?.(data);
        }
      })
      .catch(() => {
        // Leave existing status if live probe fails
      });
    return () => {
      active = false;
    };
  }, [chamberId, tab, onA3StatusLoaded]);

  useEffect(() => {
    if (chamberId !== 'B1' || tab !== 'dependencies') return;
    let active = true;
    fetch('/api/chambers/b1/status')
      .then((res) => (res.ok ? (res.json() as Promise<B1ServerStatus>) : null))
      .then((data) => {
        if (active && data) {
          setLiveB1Status(data);
          onB1StatusLoaded?.(data);
        }
      })
      .catch(() => {
        // Leave existing status if live probe fails
      });
    return () => {
      active = false;
    };
  }, [chamberId, tab, onB1StatusLoaded]);

  useEffect(() => {
    if (chamberId !== "B2" || tab !== "dependencies") return;
    let active = true;
    fetch("/api/chambers/b2/status")
      .then((res) => (res.ok ? (res.json() as Promise<B2ServerStatus>) : null))
      .then((data) => {
        if (active && data) {
          setLiveB2Status(data);
          onB2StatusLoaded?.(data);
        }
      })
      .catch(() => {
        // Leave existing status if live probe fails
      });
    return () => {
      active = false;
    };
  }, [chamberId, tab, onB2StatusLoaded]);
  const def = CHAMBER_DEFINITIONS[chamberId];
  const statusText = getChamberStatusText(state, chamberId);
  const effectiveMode: ChamberExecutionMode =
    runtime.runCount > 0 ? runtime.executionMode : resolveExecutionMode(adapter);

  if (tab === 'ingress') {
    const liveSubmission = buildChamberInputSubmission(state, chamberId, { adapter });
    const ingress = runtime.ingress ?? {
      source: liveSubmission.source,
      version: liveSubmission.version,
      payload: liveSubmission.payload,
      requiredFields: liveSubmission.requiredFields,
      optionalFields: liveSubmission.optionalFields,
      upstreamReferences: liveSubmission.upstreamReferences,
      validationResults: liveSubmission.validationResults,
      receivedAt: null,
    };

    const hasPayload = ingress.payload !== null && ingress.payload !== undefined;

    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-950">Ingress</h3>
              <p className="mt-0.5 text-[13px] text-slate-700">{def.inputLabel}</p>
            </div>
            <span className="font-mono text-xs text-slate-600">
              {ingress.receivedAt ? `Captured at ${ingress.receivedAt}` : 'Pre-execution intake view'}
            </span>
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Input source</dt>
              <dd className="text-right font-semibold text-slate-950">
                {ingress.source ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Input version</dt>
              <dd className="font-mono text-[13px] font-medium text-slate-950">
                {ingress.version ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium text-slate-700">Chamber target</dt>
              <dd className="text-right text-slate-950">
                {def.id} {def.name}
              </dd>
            </div>
          </dl>
        </div>

        {chamberId === 'A3' && (() => {
          const a3Payload = (runtime.egress?.payload ?? null) as A3ManualSuccessResponse | null;
          return (
            <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
              <h4 className="text-sm font-semibold text-slate-950">
                Manual Job Ingress Lineages &amp; Digests
              </h4>
              <p className="mt-1 text-[13px] font-medium text-slate-800">
                A1 Disk &amp; A2 Retrieval Bypassed (null — not forged)
              </p>
              <dl className="mt-3 space-y-2 text-[13px]">
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">Ingress mode</dt>
                  <dd className="font-mono font-semibold text-slate-950">
                    {a3Payload?.a3_result?.ingress_mode ?? 'OPERATOR_SUPPLIED_TEXT'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">raw_posting_sha256</dt>
                  <dd className="font-mono text-slate-950">
                    {a3Payload?.intake?.raw_posting_sha256 ?? 'Pending execution'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-medium text-slate-700">intake_sha256</dt>
                  <dd className="font-mono text-slate-950">
                    {a3Payload?.intake?.intake_sha256 ?? 'Pending execution'}
                  </dd>
                </div>
              </dl>
            </div>
          );
        })()}
        {chamberId === 'B1' && (() => {
          const b1Payload = (runtime.egress?.payload ?? null) as B1RunnerPayload | null;
          return (
            <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
              <h4 className="text-sm font-semibold text-slate-950">
                B1 Manual-Ingress Lineage &amp; Digests
              </h4>
              <p className="mt-1 text-[13px] font-medium text-slate-800">
                A1 Disk &amp; A2 Retrieval Bypassed (null — not forged)
              </p>
              <dl className="mt-3 space-y-2 text-[13px]">
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">Ingress mode</dt>
                  <dd className="font-mono font-semibold text-slate-950">
                    OPERATOR_SUPPLIED_TEXT
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">Draft lineage</dt>
                  <dd className="font-mono text-slate-950">
                    {state.b1DecoupleDraft.lineage}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">run_id / target_id</dt>
                  <dd className="font-mono text-slate-950">
                    {b1Payload?.b1_result?.run_id ?? 'Pending execution'} /{' '}
                    {b1Payload?.b1_result?.target_id ?? 'Pending execution'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">target_source_sha256</dt>
                  <dd className="font-mono text-slate-950">
                    {b1Payload?.b1_result?.receipt?.target_source_sha256 ?? 'Pending execution'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-medium text-slate-700">disk_id / disk_sha256 / dispatch_id</dt>
                  <dd className="font-mono text-slate-950">null / null / null</dd>
                </div>
              </dl>
            </div>
          );
        })()}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
            <h4 className="text-sm font-semibold text-slate-950">Required &amp; optional fields</h4>
            <div className="mt-3 space-y-2 text-[13px]">
              {ingress.requiredFields.length === 0 && ingress.optionalFields.length === 0 ? (
                <p className="text-slate-600">No input field definitions supplied.</p>
              ) : (
                <>
                  {ingress.requiredFields.map((field) => (
                    <div
                      key={`req-${field.key}`}
                      className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 last:border-b-0"
                    >
                      <div>
                        <span className="font-semibold text-slate-950">{field.label}</span>{' '}
                        <span className="font-mono text-xs text-slate-600">(required)</span>
                      </div>
                      <span
                        className={`font-semibold ${
                          field.present ? 'text-emerald-800' : 'text-amber-900'
                        }`}
                      >
                        {field.present ? 'Present' : 'Missing'}
                      </span>
                    </div>
                  ))}
                  {ingress.optionalFields.map((field) => (
                    <div
                      key={`opt-${field.key}`}
                      className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 last:border-b-0"
                    >
                      <div>
                        <span className="font-medium text-slate-900">{field.label}</span>{' '}
                        <span className="font-mono text-xs text-slate-600">(optional)</span>
                      </div>
                      <span className="text-slate-700">
                        {field.present ? 'Present' : 'Empty'}
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
              <h4 className="text-sm font-semibold text-slate-950">Upstream artifact references</h4>
              {ingress.upstreamReferences.length === 0 ? (
                <p className="mt-2 text-[13px] text-slate-600">None (entry chamber)</p>
              ) : (
                <ul className="mt-2.5 space-y-2 text-[13px]">
                  {ingress.upstreamReferences.map((ref, idx) => (
                    <li
                      key={`${ref.chamberId}-${idx}`}
                      className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <div className="font-semibold text-slate-950">{ref.label}</div>
                        <div className="font-mono text-xs text-slate-600">
                          Artifact: {ref.artifactId ?? 'Unavailable'} · Version: {ref.version ?? 'Unavailable'}
                        </div>
                      </div>
                      <span
                        className={`font-semibold ${
                          ref.available ? 'text-emerald-800' : 'text-amber-900'
                        }`}
                      >
                        {ref.available ? 'Available' : 'Unavailable'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
              <h4 className="text-sm font-semibold text-slate-950">Input validation results</h4>
              {ingress.validationResults.length === 0 ? (
                <p className="mt-2 text-[13px] text-slate-600">No validation checks recorded.</p>
              ) : (
                <ul className="mt-2.5 space-y-2 text-[13px]">
                  {ingress.validationResults.map((res, idx) => (
                    <li
                      key={`${res.field}-${idx}`}
                      className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <span className="font-mono text-xs font-semibold text-slate-800">
                          {res.field}
                        </span>
                        <p className="text-slate-700">{res.message}</p>
                      </div>
                      <span
                        className={`shrink-0 font-semibold ${
                          res.valid ? 'text-emerald-800' : 'text-red-800'
                        }`}
                      >
                        {res.valid ? 'Valid' : 'Invalid'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">Actual received payload</h4>
          {hasPayload ? (
            <pre className="mt-2.5 max-h-72 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
              {formatRawPayload(ingress.payload)}
            </pre>
          ) : (
            <p className="mt-2 text-[13px] text-slate-600">None — no input payload received yet.</p>
          )}
        </div>
      </div>
    );
  }

  if (tab === 'processing') {
    const p = runtime.processing;
    const moduleLabel =
      p.moduleName ?? adapter?.moduleName ?? 'Not connected';
    const moduleId = p.moduleId ?? adapter?.moduleId ?? 'Unavailable';
    const moduleVersion = p.moduleVersion ?? adapter?.moduleVersion ?? 'Unavailable';

    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h3 className="text-[15px] font-semibold text-slate-950">Processing</h3>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Module identity &amp; version</dt>
              <dd className="text-right font-mono text-[13px] font-semibold text-slate-950">
                {moduleLabel} ({moduleId} · {moduleVersion})
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Execution mode</dt>
              <dd className="font-semibold text-slate-950">{formatExecutionMode(effectiveMode)}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Run identifier &amp; attempt</dt>
              <dd className="font-mono text-[13px] font-medium text-slate-950 tabular-nums">
                {p.runId ?? 'None'} · Attempt #{p.attemptNumber}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Current processing stage</dt>
              <dd className="text-right font-medium text-slate-950">
                {p.currentStage ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Start time &amp; elapsed duration</dt>
              <dd className="font-mono text-[13px] font-medium text-slate-950 tabular-nums">
                {p.startedAtLabel ?? 'Unavailable'} · {formatDuration(p.elapsedMs)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium text-slate-700">Module-supplied progress</dt>
              <dd className="font-mono text-[13px] text-slate-950">
                {p.progress
                  ? [
                      p.progress.percent !== null && p.progress.percent !== undefined
                        ? `${p.progress.percent}%`
                        : null,
                      p.progress.completedUnits !== null && p.progress.completedUnits !== undefined
                        ? `${p.progress.completedUnits}/${p.progress.totalUnits ?? '?'}`
                        : null,
                      p.progress.message ?? null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Not supplied'
                  : 'Not supplied'}
              </dd>
            </div>
          </dl>
        </div>

        {chamberId === 'A3' && (() => {
          const a3Payload = (runtime.egress?.payload ?? null) as A3ManualSuccessResponse | null;
          return (
            <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
              <h4 className="text-sm font-semibold text-slate-950">
                Python A3 Execution Identifiers
              </h4>
              <dl className="mt-3 space-y-2 text-[13px]">
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">operation_id</dt>
                  <dd className="font-mono text-slate-950">
                    {a3Payload?.a3_result?.operation_id ?? 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">receipt_id</dt>
                  <dd className="font-mono text-slate-950">
                    {a3Payload?.a3_result?.a3_receipt?.receipt_id ?? 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-medium text-slate-700">first_commit_utc</dt>
                  <dd className="font-mono text-slate-950">
                    {a3Payload?.a3_result?.a3_receipt?.first_commit_utc ?? 'Unavailable'}
                  </dd>
                </div>
              </dl>
            </div>
          );
        })()}
        {chamberId === 'B1' && (() => {
          const b1Payload = (runtime.egress?.payload ?? null) as B1RunnerPayload | null;
          return (
            <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
              <h4 className="text-sm font-semibold text-slate-950">
                Python B1 Execution Identifiers
              </h4>
              <dl className="mt-3 space-y-2 text-[13px]">
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">run_id</dt>
                  <dd className="font-mono text-slate-950">
                    {b1Payload?.b1_result?.run_id ?? 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">target_id</dt>
                  <dd className="font-mono text-slate-950">
                    {b1Payload?.b1_result?.target_id ?? 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">b1_result_sha256</dt>
                  <dd className="font-mono text-slate-950">
                    {b1Payload?.b1_result_sha256 ?? 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                  <dt className="font-medium text-slate-700">status</dt>
                  <dd className="font-mono text-slate-950">
                    {b1Payload?.status ?? 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-medium text-slate-700">approval_scope</dt>
                  <dd className="font-mono text-slate-950">
                    {b1Payload?.approval_scope ?? 'Unavailable'}
                  </dd>
                </div>
              </dl>
            </div>
          );
        })()}

        {(runtime.lastError || runtime.status === 'hung' || p.warnings.length > 0) && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-[13px] text-amber-950">
            <div className="font-semibold">Errors, warnings &amp; stalled state</div>
            {runtime.lastError && <p className="mt-1">Error: {runtime.lastError}</p>}
            {runtime.status === 'hung' && (
              <p className="mt-1">Execution stalled — Retry is enabled.</p>
            )}
            {p.warnings.map((w, idx) => (
              <p key={idx} className="mt-1">
                Warning: {w}
              </p>
            ))}
          </div>
        )}

        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">Returned execution events</h4>
          {p.events.length === 0 ? (
            <p className="mt-2 text-[13px] text-slate-600">
              {runtime.runCount === 0
                ? 'No execution events recorded in this session.'
                : runtime.moduleExecuted
                ? 'No events emitted by the connected module.'
                : 'No events — no computational module is connected for this chamber.'}
            </p>
          ) : (
            <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto text-[13px]">
              {p.events.map((evt) => (
                <li
                  key={evt.id}
                  className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 last:border-b-0 last:pb-0"
                >
                  <div>
                    <span className="font-mono text-xs font-semibold uppercase text-slate-700">
                      [{evt.level}]
                    </span>{' '}
                    {evt.stage && (
                      <span className="font-mono text-xs text-slate-600">({evt.stage}) </span>
                    )}
                    <span className="text-slate-950">{evt.message}</span>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-slate-600 tabular-nums">
                    {evt.timestamp}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  if (tab === 'egress') {
    const egress = runtime.egress;
    const hasPayload =
      egress !== null && egress.payload !== undefined && egress.payload !== null;
    const rawText = hasPayload ? formatRawPayload(egress.payload) : '';

    const handleCopy = async () => {
      if (!hasPayload) return;
      try {
        await navigator.clipboard.writeText(rawText);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // Clipboard unavailable in restricted browser context
      }
    };

    const handleDownload = () => {
      if (!hasPayload) return;
      const isJson = typeof egress?.payload !== 'string';
      const blob = new Blob([rawText], {
        type: isJson ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${chamberId.toLowerCase()}-${egress?.artifactId ?? 'output'}.${
        isJson ? 'json' : 'txt'
      }`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };

    const stagingLabel =
      egress?.stagingStatus === 'checked_in_shared'
        ? 'Approved & checked into shared library (verified)'
        : egress?.stagingStatus === 'approved_local'
        ? 'Approved locally — Shared library not connected (not checked in)'
        : egress?.stagingStatus === 'staged_local'
        ? 'Staged downstairs (not approved)'
        : 'None — no output staged';

    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-950">Egress</h3>
              <p className="mt-0.5 text-[13px] text-slate-700">
                Expected artifact role: {def.outputLabel}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!hasPayload}
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                disabled={!hasPayload}
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Output artifact identity &amp; version</dt>
              <dd className="font-mono text-[13px] font-semibold text-slate-950">
                {egress?.artifactId ?? 'Unavailable'} · {egress?.artifactVersion ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Schema or format</dt>
              <dd className="font-mono text-[13px] font-medium text-slate-950">
                {egress?.schemaOrFormat ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Staging vs shared library status</dt>
              <dd className="text-right font-semibold text-slate-950">{stagingLabel}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Artifact location</dt>
              <dd className="text-right text-slate-900">
                {egress?.artifactLocation ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium text-slate-700">Downstream destination</dt>
              <dd className="text-right text-slate-900">
                {egress?.downstreamDestination ?? getDownstreamGateStatus(state, chamberId)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">Human-readable preview</h4>
          {egress?.humanPreview ? (
            <div className="mt-3">
              <PreviewBlock preview={egress.humanPreview} />
            </div>
          ) : (
            <p className="mt-2 text-[13px] text-slate-600">
              {hasPayload
                ? 'No formatted preview provided by module — inspect raw structured payload below.'
                : 'Unavailable — no output returned.'}
            </p>
          )}
        </div>

        {chamberId === 'A3' && hasPayload && (() => {
          const a3Payload = egress!.payload as A3ManualSuccessResponse;
          return (
            <div className="grid grid-cols-1 gap-4">
              <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
                <h4 className="text-sm font-semibold text-slate-950">a3_result JSON</h4>
                <pre className="mt-2.5 max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
                  {formatRawPayload(a3Payload.a3_result)}
                </pre>
              </div>
              <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
                <h4 className="text-sm font-semibold text-slate-950">sidecar JSON</h4>
                <pre className="mt-2.5 max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
                  {formatRawPayload(a3Payload.sidecar)}
                </pre>
              </div>
              <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
                <h4 className="text-sm font-semibold text-slate-950">envelope JSON</h4>
                <pre className="mt-2.5 max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
                  {formatRawPayload(a3Payload.envelope)}
                </pre>
              </div>
            </div>
          );
        })()}
        {chamberId === 'B1' && hasPayload && (() => {
          const b1Payload = egress!.payload as B1RunnerPayload;
          return (
            <div className="grid grid-cols-1 gap-4">
              <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
                <h4 className="text-sm font-semibold text-slate-950">b1_result JSON</h4>
                <pre className="mt-2.5 max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
                  {formatRawPayload(b1Payload.b1_result)}
                </pre>
              </div>
            </div>
          );
        })()}

        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">Raw structured-data inspection</h4>
          {hasPayload ? (
            <pre className="mt-2.5 max-h-80 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
              {rawText}
            </pre>
          ) : (
            <p className="mt-2 text-[13px] text-slate-600">None — no payload returned.</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">Provenance &amp; integrity</h4>
          {egress?.provenance ? (
            <dl className="mt-2.5 space-y-2 text-[13px]">
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Integrity digest</dt>
                <dd className="font-mono text-slate-950">
                  {egress.provenance.digest ?? 'Not supplied'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Generated at</dt>
                <dd className="font-mono text-slate-950">
                  {egress.provenance.generatedAt ?? 'Not supplied'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="font-medium text-slate-700">Source references</dt>
                <dd className="text-right text-slate-900">
                  {egress.provenance.sourceRefs && egress.provenance.sourceRefs.length > 0
                    ? egress.provenance.sourceRefs.join(', ')
                    : 'Not supplied'}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-[13px] text-slate-600">
              Not supplied — provenance metadata is unavailable.
            </p>
          )}
        </div>
      </div>
    );
  }

  if (tab === 'verification') {
    const v = runtime.verification;

    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h3 className="text-[15px] font-semibold text-slate-950">Verification</h3>
          <p className="mt-1 text-[13px] text-slate-700">
            Execution completion is not automatically verification success. Explicit operator Approve is required after verification clears.
          </p>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Verification disposition</dt>
              <dd className="font-semibold capitalize text-slate-950">
                {v?.disposition ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Independent verification status</dt>
              <dd className="font-semibold text-slate-950">
                {v?.independentVerificationStatus ?? 'Unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
              <dt className="font-medium text-slate-700">Verification receipt</dt>
              <dd className="font-mono text-[13px] text-slate-950">
                {v?.receipt ?? 'None'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium text-slate-700">Outstanding blockers</dt>
              <dd className="text-right font-medium text-slate-950">
                {v && v.blockers.length > 0 ? v.blockers.join('; ') : 'None'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">Individual verification checks</h4>
          {!v || v.checks.length === 0 ? (
            <p className="mt-2 text-[13px] text-slate-600">
              {runtime.runCount === 0
                ? 'No verification checks have run yet.'
                : 'No verification results returned from a connected module or verifier.'}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-md border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-[13px]">
                <thead className="bg-slate-100 text-xs font-semibold text-slate-800">
                  <tr>
                    <th className="px-3 py-2">Check</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Expected</th>
                    <th className="px-3 py-2">Observed</th>
                    <th className="px-3 py-2">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {v.checks.map((chk) => (
                    <tr key={chk.id}>
                      <td className="px-3 py-2 font-medium text-slate-950">{chk.label}</td>
                      <td className="px-3 py-2 font-mono text-xs uppercase text-slate-800">
                        {chk.status}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{chk.expected ?? 'Unavailable'}</td>
                      <td className="px-3 py-2 text-slate-900">{chk.observed ?? 'Unavailable'}</td>
                      <td className="px-3 py-2 text-slate-700">{chk.evidence ?? 'None'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (tab === 'dependencies') {
  const effectiveA3Status = liveA3Status ?? state.a3ServerStatus;
  const effectiveB1Status = liveB1Status ?? state.b1ServerStatus;
    const effectiveB2Status = liveB2Status ?? state.b2ServerStatus;
  const stateForDeps =
    chamberId === 'A3' && effectiveA3Status
      ? { ...state, a3ServerStatus: effectiveA3Status }
      : chamberId === 'B1' && effectiveB1Status
      ? { ...state, b1ServerStatus: effectiveB1Status }
        : chamberId === 'B2' && effectiveB2Status
          ? { ...state, b2ServerStatus: effectiveB2Status }
          : state;
    const baseDeps = buildChamberDependencies(stateForDeps, chamberId, adapter);
    const deps =
      chamberId === 'A1' && a1ServerStatus
        ? baseDeps.map((dep) => {
            if (dep.id === 'dep-python-runtime') {
              const hasPy = Boolean(a1ServerStatus.pythonVersion);
              const isDeclared = Boolean(
                a1ServerStatus.pythonVersion?.includes('3.12')
              );
              return {
                ...dep,
                status: !hasPy
                  ? ('missing' as const)
                  : isDeclared
                  ? ('available' as const)
                  : ('incompatible' as const),
                detail: hasPy
                  ? `Host ${a1ServerStatus.pythonVersion} (${a1ServerStatus.pythonExecutable}) · Manifest declares ${a1ServerStatus.declaredRuntime}`
                  : 'Python interpreter unavailable on host.',
              };
            }
            if (dep.id === 'dep-a1-source') {
              return {
                ...dep,
                status: a1ServerStatus.sourceIntegrity.a1ScriptMatched
                  ? ('available' as const)
                  : ('missing' as const),
                detail: a1ServerStatus.sourceIntegrity.a1ScriptMatched
                  ? `Verified SHA-256 ${a1ServerStatus.sourceIntegrity.a1ScriptSha256?.slice(0, 12)}...`
                  : 'Missing or SHA-256 mismatch.',
              };
            }
            if (dep.id === 'dep-common-source') {
              return {
                ...dep,
                status: a1ServerStatus.sourceIntegrity.commonScriptMatched
                  ? ('available' as const)
                  : ('missing' as const),
                detail: a1ServerStatus.sourceIntegrity.commonScriptMatched
                  ? `Verified SHA-256 ${a1ServerStatus.sourceIntegrity.commonScriptSha256?.slice(0, 12)}...`
                  : 'Missing or SHA-256 mismatch.',
              };
            }
            return dep;
          })
        : baseDeps;
    const upstreamDeps = deps.filter((d) => d.kind === 'upstream_artifact');
    const moduleDeps = deps.filter((d) => d.kind === 'module');
    const serviceDeps = deps.filter((d) => d.kind === 'external_service');
    const missingOrBlocked = deps.filter((d) => d.status !== 'available');

    const renderGroup = (title: string, items: typeof deps) => (
      <div>
        <div className="text-[13px] font-semibold text-slate-700">{title}</div>
        {items.length === 0 ? (
          <p className="mt-1.5 text-[13px] text-slate-600">None required.</p>
        ) : (
          <ul className="mt-2 space-y-2 text-[13px]">
            {items.map((dep) => (
              <li
                key={dep.id}
                className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 last:border-b-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-950">{dep.name}</div>
                  <div className="text-slate-700 [overflow-wrap:anywhere]">{dep.detail}</div>
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-semibold uppercase ${
                    dep.status === 'available'
                      ? 'text-emerald-800'
                      : dep.status === 'unverified'
                      ? 'text-slate-700'
                      : 'text-amber-900'
                  }`}
                >
                  {dep.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );

    return (
      <div className="space-y-4">
        {chamberId === 'A3' && effectiveA3Status && (
          <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
            <h4 className="text-sm font-semibold text-slate-950">
              Live A3 Bridge Status (GET /api/chambers/a3/status)
            </h4>
            <dl className="mt-3 space-y-2 text-[13px]">
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Configured Python runtime (sys.executable)</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveA3Status.pythonExecutable ?? 'Unavailable'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Python version &amp; sys.version_info</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveA3Status.pythonVersion ?? 'Unavailable'}
                  {Array.isArray(effectiveA3Status.pythonVersionInfo)
                    ? ` · (${effectiveA3Status.pythonVersionInfo.join(', ')})`
                    : ''}
                  {' · '}
                  {effectiveA3Status.runtimeCompatible ? 'Matches 3.12.x' : 'Incompatible'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Declared runtime requirement</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveA3Status.declaredRuntime}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">a3_evidence_processor.py SHA-256</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveA3Status.sourceIntegrity.a3ScriptSha256 ?? 'Missing'} (
                  {effectiveA3Status.sourceIntegrity.a3ScriptMatched ? 'Matched' : 'Mismatch'})
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">common.py SHA-256</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveA3Status.sourceIntegrity.commonScriptSha256 ?? 'Missing'} (
                  {effectiveA3Status.sourceIntegrity.commonScriptMatched ? 'Matched' : 'Mismatch'})
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">A1 / A2</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveA3Status.upstreamChambers.A1} / {effectiveA3Status.upstreamChambers.A2}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="font-medium text-slate-700">A4</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveA3Status.downstreamChamber.A4}
                </dd>
              </div>
            </dl>
          </div>
        )}
        {chamberId === 'B1' && effectiveB1Status && (
          <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
            <h4 className="text-sm font-semibold text-slate-950">
              Live B1 Bridge Status (GET /api/chambers/b1/status)
            </h4>
            <dl className="mt-3 space-y-2 text-[13px]">
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Configured Python runtime (sys.executable)</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveB1Status.pythonExecutable ?? 'Unavailable'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Python version &amp; sys.version_info</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveB1Status.pythonVersion ?? 'Unavailable'}
                  {' · '}
                  {effectiveB1Status.runtimeCompatible ? 'Matches 3.12.x' : 'Incompatible'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">Declared runtime requirement</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveB1Status.declaredRuntime}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">b1_decouple.py SHA-256</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveB1Status.sourceIntegrity.b1ScriptSha256 ?? 'Missing'} (
                  {effectiveB1Status.sourceIntegrity.b1ScriptMatched ? 'Matched' : 'Mismatch'})
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">common.py SHA-256</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveB1Status.sourceIntegrity.commonScriptSha256 ?? 'Missing'} (
                  {effectiveB1Status.sourceIntegrity.commonScriptMatched ? 'Matched' : 'Mismatch'})
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
                <dt className="font-medium text-slate-700">A1 / A2</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveB1Status.upstreamChambers.A1} / {effectiveB1Status.upstreamChambers.A2}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="font-medium text-slate-700">B2</dt>
                <dd className="font-mono text-slate-950">
                  {effectiveB1Status.downstreamChamber.B2}
                </dd>
              </div>
            </dl>
          </div>
        )}

    {chamberId === "B2" && effectiveB2Status && (
      <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
        <h4 className="text-sm font-semibold text-slate-950">
          Live B2 Bridge Status (GET /api/chambers/b2/status)
        </h4>
        <dl className="mt-3 space-y-2 text-[13px]">
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">Configured Python runtime (sys.executable)</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.pythonExecutable ?? "Unavailable"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">Python version</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.pythonVersion ?? "Unavailable"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">Runtime compatible</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.runtimeCompatible ? "Matches 3.12.x" : "Incompatible"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">Declared runtime requirement</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.declaredRuntime}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">common.py SHA-256</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.sourceIntegrity.commonScriptSha256 ?? "Missing"}{" "}{effectiveB2Status.sourceIntegrity.commonScriptMatched ? "(matched)" : "(MISMATCH)"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">b1_decouple.py SHA-256</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.sourceIntegrity.b1ScriptSha256 ?? "Missing"}{" "}{effectiveB2Status.sourceIntegrity.b1ScriptMatched ? "(matched)" : "(MISMATCH)"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">b2_target_tree.py SHA-256</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.sourceIntegrity.b2ScriptSha256 ?? "Missing"}{" "}{effectiveB2Status.sourceIntegrity.b2ScriptMatched ? "(matched)" : "(MISMATCH)"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">Upstream B1</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.upstreamChambers.B1}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
            <dt className="font-medium text-slate-700">Downstream B3</dt>
            <dd className="font-mono text-slate-950">
              {effectiveB2Status.downstreamChamber.B3}
            </dd>
          </div>
        </dl>
      </div>
    )}
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs space-y-5">
          <h3 className="text-[15px] font-semibold text-slate-950">Dependencies</h3>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {renderGroup('Required upstream artifacts', upstreamDeps)}
            {renderGroup('Required computational modules', moduleDeps)}
            {renderGroup('Required external services', serviceDeps)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">
            Missing or unavailable dependencies
          </h4>
          {missingOrBlocked.length === 0 ? (
            <p className="mt-2 text-[13px] text-emerald-800 font-medium">
              All declared dependencies are available.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-[13px] text-slate-800">
              {missingOrBlocked.map((dep) => (
                <li key={`miss-${dep.id}`}>
                  <span className="font-semibold text-slate-950">{dep.name}:</span>{' '}
                  <span className="font-mono text-xs uppercase text-amber-900">[{dep.status}]</span>{' '}
                  {dep.detail}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  const localPayloadLabel =
    runtime.checkInStatus === 'checked_in' && runtime.hasLocalPayload
      ? 'Checked into shared library (verified)'
      : runtime.status === 'approved' && runtime.hasLocalPayload
      ? runtime.egress?.artifactLocation ?? 'Approved locally (local artifact store)'
      : runtime.hasLocalPayload
      ? 'Staged downstairs (unapproved)'
      : 'None';

  const checkInLabel =
    runtime.checkInStatus === 'checked_in'
      ? `Checked in (${runtime.approvedVersion ?? 'approved'})`
      : runtime.checkInStatus === 'approved_local_not_checked_in'
      ? 'Not checked in — shared library not connected (local approval preserved)'
      : runtime.checkInStatus === 'checkin_failed'
      ? 'Check-in failed'
      : runtime.checkInStatus === 'bypassed'
      ? 'Bypassed'
      : 'Not checked in';

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
        <h3 className="text-[15px] font-semibold text-slate-950">Operational State</h3>
        <dl className="mt-3 space-y-2.5 text-sm">
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
            <dt className="font-medium text-slate-700">Chamber status</dt>
            <dd className="font-semibold text-slate-950">{statusText}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
            <dt className="font-medium text-slate-700">Execution mode</dt>
            <dd className="font-semibold text-slate-950">{formatExecutionMode(effectiveMode)}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
            <dt className="font-medium text-slate-700">Start &amp; completion timestamps</dt>
            <dd className="font-mono text-[13px] font-medium text-slate-950 tabular-nums">
              {runtime.processing.startedAtLabel ?? 'Unavailable'} -&gt;{' '}
              {runtime.processing.completedAtLabel ?? 'Unavailable'}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
            <dt className="font-medium text-slate-700">Latest error</dt>
            <dd className="text-right text-slate-900">{runtime.lastError ?? 'None'}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
            <dt className="font-medium text-slate-700">Local payload status</dt>
            <dd className="text-right font-medium text-slate-950">{localPayloadLabel}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
            <dt className="font-medium text-slate-700">Approval disposition</dt>
            <dd className="capitalize font-semibold text-slate-950">
              {runtime.approvalDisposition}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-2">
            <dt className="font-medium text-slate-700">Shared-library check-in status</dt>
            <dd className="text-right font-medium text-slate-950">{checkInLabel}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="font-medium text-slate-700">Downstream gate status</dt>
            <dd className="text-right text-slate-900">
              {getDownstreamGateStatus(state, chamberId)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-950">Run &amp; attempt history</h4>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            {runtime.attemptHistory.length} attempt(s)
          </span>
        </div>

        {runtime.attemptHistory.length === 0 ? (
          <p className="mt-2 text-[13px] text-slate-600">No execution attempts recorded.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-md border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-[13px]">
              <thead className="bg-slate-100 text-xs font-semibold text-slate-800">
                <tr>
                  <th className="px-3 py-2">Attempt</th>
                  <th className="px-3 py-2">Mode</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Disposition</th>
                  <th className="px-3 py-2">Started / Completed</th>
                  <th className="px-3 py-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {runtime.attemptHistory.map((attempt) => (
                  <tr key={attempt.runId}>
                    <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-950">
                      #{attempt.attemptNumber} ({attempt.runId})
                      {attempt.isRetry ? ' · retry' : ''}
                    </td>
                    <td className="px-3 py-2 text-slate-800">
                      {formatExecutionMode(attempt.executionMode)}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-900">
                      {attempt.status}
                    </td>
                    <td className="px-3 py-2 capitalize text-slate-900">
                      {attempt.operatorDisposition}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-700 tabular-nums">
                      {attempt.startedAtLabel ?? 'Unavailable'} -&gt;{' '}
                      {attempt.completedAtLabel ?? 'Unavailable'}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {attempt.rejectionReason
                        ? `Rejected: ${attempt.rejectionReason}`
                        : attempt.error ??
                          (attempt.metadata
                            ? `receipt_id=${String(attempt.metadata.receipt_id ?? attempt.artifactId ?? '—')} · observation_uuid=${String(attempt.metadata.observation_uuid ?? '—')} · first_commit_utc=${String(attempt.metadata.first_commit_utc ?? '—')} · operation_id=${String(attempt.metadata.operation_id ?? '—')}`
                            : attempt.artifactId
                            ? `Artifact ${attempt.artifactId}`
                            : '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
