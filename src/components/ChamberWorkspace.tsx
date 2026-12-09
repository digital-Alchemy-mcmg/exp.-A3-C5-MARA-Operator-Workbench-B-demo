import { AlertCircle, Check, HardDrive, Play, RotateCcw, XCircle } from 'lucide-react';
import { CHAMBER_DEFINITIONS } from '../data/workflowStructure';
import {
  canAdmitPosting,
  canApproveChamber,
  canDisapproveChamber,
  canRetryChamber,
  canStartChamber,
  getChamberStatusText,
  isJobAvailableForB1,
} from '../engine/workflowEngine';
import {
  A3ServerStatus,
  B1DecoupleDraft,
  B1ServerStatus,
  B2ServerStatus,
  ChamberId,
  ChamberModuleAdapter,
  FlowId,
  InspectionTab,
  ManualJobIngressDraft,
  PostingIntakeDraft,
  ScoutSearchCriteria,
  WorkflowState,
} from '../types/mara';
import { StatusText } from './StatusText';
import { FactoryViews } from './chamberViews/FactoryViews';
import { MaraViews } from './chamberViews/MaraViews';
import { ScoutViews } from './chamberViews/ScoutViews';
import { SecondaryTabViews } from './chamberViews/SecondaryTabViews';

interface ChamberWorkspaceProps {
  state: WorkflowState;
  chamberId: ChamberId;
  adapter: ChamberModuleAdapter | null;
  onStart: (chamberId: ChamberId) => void;
  onRetry: (chamberId: ChamberId) => void;
  onOpenDisapprove: (chamberId: ChamberId) => void;
  onUpdateDisapproveDraft: (text: string) => void;
  onConfirmDisapprove: (chamberId: ChamberId) => void;
  onRestartLeg: (flowId: FlowId) => void;
  onApprove: (chamberId: ChamberId) => void;
  onSelectTab: (tab: InspectionTab) => void;
  onChangeVoyantUrl: (url: string) => void;
  onPingVoyant: () => void;
  onUpdatePostingDraft: (patch: Partial<PostingIntakeDraft>) => void;
  onAdmitPosting: () => void;
  onUpdateScoutCriteria: (patch: Partial<ScoutSearchCriteria>) => void;
  onUpdateManualJobIngressDraft: (patch: Partial<ManualJobIngressDraft>) => void;
  onA3StatusLoaded: (status: A3ServerStatus) => void;
  b1DecoupleDraft: B1DecoupleDraft;
  b1ServerStatus: B1ServerStatus | null;
  b2ServerStatus: B2ServerStatus | null;
  onUpdateB1DecoupleDraft: (patch: Partial<B1DecoupleDraft>) => void;
  onLoadB1Lineage: () => void;
  onB1StatusLoaded: (status: B1ServerStatus) => void;
  onB2StatusLoaded: (status: B2ServerStatus) => void;
}

const INSPECTION_TABS: Array<{ id: InspectionTab; label: string }> = [
  { id: 'work', label: 'Inspection' },
  { id: 'ingress', label: 'Ingress' },
  { id: 'processing', label: 'Processing' },
  { id: 'egress', label: 'Egress' },
  { id: 'verification', label: 'Verification' },
  { id: 'dependencies', label: 'Dependencies' },
  { id: 'operational_state', label: 'Operational State' },
];

export function ChamberWorkspace({
  state,
  chamberId,
  adapter,
  onStart,
  onRetry,
  onOpenDisapprove,
  onUpdateDisapproveDraft,
  onConfirmDisapprove,
  onRestartLeg,
  onApprove,
  onSelectTab,
  onChangeVoyantUrl,
  onPingVoyant,
  onUpdatePostingDraft,
  onAdmitPosting,
  onUpdateScoutCriteria,
  onUpdateManualJobIngressDraft,
  onA3StatusLoaded,
  b1DecoupleDraft,
  b1ServerStatus,
  b2ServerStatus,
  onUpdateB1DecoupleDraft,
  onLoadB1Lineage,
  onB1StatusLoaded,
  onB2StatusLoaded,
}: ChamberWorkspaceProps) {
  const def = CHAMBER_DEFINITIONS[chamberId];
  const runtime = state.chambers[chamberId];

  const startEnabled = canStartChamber(state, chamberId, { adapter });
  const retryEnabled = canRetryChamber(state, chamberId);
  const disapproveEnabled = canDisapproveChamber(state, chamberId);
  const approveEnabled = canApproveChamber(state, chamberId);
  const statusLabel = getChamberStatusText(state, chamberId, adapter);

  const isBypassed = runtime.status === 'bypassed';
  const hasRejectionNote = runtime.rejectionReason.trim().length > 0;
  const draftReasonReady = state.disapproveDraft.trim().length > 0;

  const isCauterizedManual =
    isBypassed && state.entryMode === 'scout' && (chamberId === 'A1' || chamberId === 'A2');

  const moduleBadgeText = isCauterizedManual
    ? 'Module · Disconnected — Replaced by Manual Job Ingress'
    : adapter
    ? adapter.executionMode === 'synthetic_demo'
      ? `Synthetic demo · ${adapter.moduleName} (${adapter.moduleVersion})`
      : `Module · ${adapter.moduleName} (${adapter.moduleVersion})`
    : 'Module · Not connected';

  return (
    <div className="bg-slate-100 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-700">
              <HardDrive className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
              Downstairs · Local inspection
            </span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <StatusText status={runtime.status} label={statusLabel} canStart={startEnabled} />
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-xs font-medium text-slate-700">
              {moduleBadgeText}
            </span>
            {runtime.approvedVersion && runtime.status === 'approved' && (
              <>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[13px] font-medium text-slate-700">
                  {runtime.checkInStatus === 'checked_in'
                    ? `Checked in ${runtime.approvedVersion}`
                    : `Approved locally ${runtime.approvedVersion} (shared library not connected)`}
                </span>
              </>
            )}
          </div>

          <h2 className="mt-1.5 font-display text-xl font-bold text-slate-950">
            {def.id} {def.name}
          </h2>
          <p className="mt-1 text-[15px] text-slate-800">
            <span className="font-semibold text-slate-950">What am I approving?</span>{' '}
            {def.shortQuestion}
          </p>
        </div>

        <div
          aria-label="Chamber operator controls"
          className="flex flex-wrap items-center gap-2 shrink-0"
        >
          <button
            type="button"
            disabled={!startEnabled}
            onClick={() => onStart(chamberId)}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Start</span>
          </button>

          <button
            type="button"
            disabled={!retryEnabled}
            onClick={() => onRetry(chamberId)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-400 bg-white px-3.5 py-2 text-[13px] font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>

          <button
            type="button"
            disabled={!disapproveEnabled}
            onClick={() => onOpenDisapprove(chamberId)}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-400 bg-white px-3.5 py-2 text-[13px] font-semibold text-red-800 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-800 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Disapprove</span>
          </button>

          <button
            type="button"
            disabled={!approveEnabled}
            onClick={() => onApprove(chamberId)}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{runtime.status === 'checkin_failed' ? 'Retry Approve' : 'Approve'}</span>
          </button>
        </div>
      </div>

      {runtime.lastError && (
        <div
          role="alert"
          className={`mt-4 flex items-start gap-2.5 rounded-md border px-4 py-3 text-[13px] font-medium ${
            runtime.status === 'checkin_failed'
              ? 'border-red-300 bg-red-50 text-red-950'
              : 'border-amber-400 bg-amber-50 text-amber-950'
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{runtime.lastError}</span>
        </div>
      )}

      {hasRejectionNote && (
        <div className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-[13px] text-red-950">
          <span className="font-semibold">Local rejection note (never checked into cloud):</span>{' '}
          {runtime.rejectionReason}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Chamber inspection tabs"
        className="mt-4 flex flex-wrap items-center gap-1 border-b border-slate-300"
      >
        {INSPECTION_TABS.map((tab) => {
          const active = state.activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectTab(tab.id)}
              className={`rounded-t-md border-b-[3px] px-3.5 py-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-900 whitespace-nowrap shrink-0 ${
                active
                  ? 'border-blue-900 bg-white font-semibold text-blue-950'
                  : 'border-transparent font-medium text-slate-700 hover:bg-slate-200/70 hover:text-slate-950'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        {state.activeTab === 'work' ? (
          <>
            {def.flow === 'A' && (
              <ScoutViews
                chamberId={chamberId}
                runtime={runtime}
                entryMode={state.entryMode}
                isBypassed={isBypassed}
                isModuleConnected={Boolean(adapter)}
                admittedPosting={state.admittedPosting}
                scoutCriteria={state.scoutCriteria}
                manualJobIngressDraft={state.manualJobIngressDraft}
                a3ServerStatus={state.a3ServerStatus}
                onUpdateScoutCriteria={onUpdateScoutCriteria}
                onUpdateManualJobIngressDraft={onUpdateManualJobIngressDraft}
              />
            )}
            {def.flow === 'B' && (
              <MaraViews
                chamberId={chamberId}
                runtime={runtime}
                isModuleConnected={Boolean(adapter)}
                voyant={state.voyant}
                jobAvailable={isJobAvailableForB1(state)}
                postingDraft={state.postingDraft}
                admittedPosting={state.admittedPosting}
                canAdmit={canAdmitPosting(state)}
                onChangeVoyantUrl={onChangeVoyantUrl}
                onPingVoyant={onPingVoyant}
                onUpdatePostingDraft={onUpdatePostingDraft}
                onAdmitPosting={onAdmitPosting}
        b1DecoupleDraft={b1DecoupleDraft}
        b1ServerStatus={b1ServerStatus}
      b1Runtime={state.chambers.B1}
      b2ServerStatus={b2ServerStatus}
        onUpdateB1DecoupleDraft={onUpdateB1DecoupleDraft}
        onLoadB1Lineage={onLoadB1Lineage}
              />
            )}
            {def.flow === 'C' && (
              <FactoryViews
                chamberId={chamberId}
                runtime={runtime}
                isModuleConnected={Boolean(adapter)}
              />
            )}
          </>
        ) : (
          <SecondaryTabViews
            state={state}
            chamberId={chamberId}
            runtime={runtime}
            tab={state.activeTab}
            adapter={adapter}
            onA3StatusLoaded={onA3StatusLoaded}
        onB1StatusLoaded={onB1StatusLoaded}
      onB2StatusLoaded={onB2StatusLoaded}
        b2ServerStatus={b2ServerStatus}
          />
        )}
      </div>

      {(state.isDisapproveOpen || runtime.status === 'rejected') && (
        <div
          aria-label="Disapproval reason panel"
          className="mt-6 rounded-lg border border-red-300 bg-white p-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={`disapprove-reason-${chamberId}`}
              className="text-[13px] font-semibold text-red-950"
            >
              Explain what is wrong with {chamberId} (kept local while rejected result stays visible above)
            </label>
            <span className="text-xs font-medium text-slate-700">
              Enter a reason to enable Retry this chamber
            </span>
          </div>

          <textarea
            id={`disapprove-reason-${chamberId}`}
            rows={2}
            value={state.disapproveDraft}
            onChange={(e) => onUpdateDisapproveDraft(e.target.value)}
            placeholder="Describe the defect or adjustment needed before rerunning..."
            className="mt-2 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-red-800 focus:outline-none focus:ring-1 focus:ring-red-800"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {runtime.status !== 'rejected' && (
                <button
                  type="button"
                  disabled={!draftReasonReady}
                  onClick={() => onConfirmDisapprove(chamberId)}
                  className="rounded-md border border-red-400 bg-red-50 px-3.5 py-1.5 text-[13px] font-semibold text-red-900 hover:bg-red-100 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  Confirm disapproval
                </button>
              )}

              <button
                type="button"
                disabled={!draftReasonReady && runtime.status !== 'rejected'}
                onClick={() => onRetry(chamberId)}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-1.5 text-[13px] font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry this chamber</span>
              </button>

              <button
                type="button"
                onClick={() => onRestartLeg(def.flow)}
                className="rounded-md border border-slate-400 bg-white px-3.5 py-1.5 text-[13px] font-semibold text-slate-900 hover:bg-slate-100"
              >
                Restart this leg (to {def.flow}1)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
