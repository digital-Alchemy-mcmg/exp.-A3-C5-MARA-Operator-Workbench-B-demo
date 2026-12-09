import { ChevronDown, ChevronRight } from 'lucide-react';
import { CHAMBER_DEFINITIONS, FLOW_DEFINITIONS } from '../data/workflowStructure';
import { getChamberModuleAdapter } from '../engine/moduleRegistry';
import {
  canStartChamber,
  getChamberStatusText,
  getFlowSummary,
} from '../engine/workflowEngine';
import {
  A3ServerStatus,
  B1DecoupleDraft,
  B1ServerStatus,
  B2ServerStatus,
  ChamberId,
  ChamberModuleRegistry,
  FlowId,
  InspectionTab,
  ManualJobIngressDraft,
  PostingIntakeDraft,
  ScoutSearchCriteria,
  WorkflowState,
} from '../types/mara';
import { ChamberWorkspace } from './ChamberWorkspace';
import { StatusText } from './StatusText';

interface FlowAccordionProps {
  state: WorkflowState;
  moduleRegistry: ChamberModuleRegistry;
  onSelectFlow: (flowId: FlowId) => void;
  onSelectChamber: (chamberId: ChamberId) => void;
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

export function FlowAccordion({
  state,
  moduleRegistry,
  onSelectFlow,
  onSelectChamber,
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
}: FlowAccordionProps) {
  return (
    <div className="space-y-4">
      {FLOW_DEFINITIONS.map((flow) => {
        const isExpanded = state.expandedFlow === flow.id;
        const summary = getFlowSummary(state, flow.id);
        const selectedChamber = state.selectedChamberByFlow[flow.id];

        if (!isExpanded) {
          return (
            <div
              key={flow.id}
              className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xs"
            >
              <button
                type="button"
                aria-expanded={false}
                onClick={() => onSelectFlow(flow.id)}
                className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-900"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
                  <span className="font-display text-[15px] font-semibold text-slate-950 whitespace-nowrap">
                    {flow.title}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`truncate text-[13px] font-medium tabular-nums ${
                      summary.hasHold
                        ? 'text-amber-900'
                        : summary.isBypassed
                        ? 'text-slate-700'
                        : summary.approvedCount === 5
                        ? 'text-emerald-800'
                        : 'text-slate-700'
                    }`}
                  >
                    {summary.label}
                  </span>
                </div>
                <span className="text-[13px] font-semibold text-blue-900 whitespace-nowrap shrink-0">
                  Expand to inspect
                </span>
              </button>
            </div>
          );
        }

        return (
          <section
            key={flow.id}
            aria-label={flow.title}
            className="overflow-hidden rounded-lg border border-slate-400/80 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <ChevronDown className="h-4 w-4 text-slate-800" aria-hidden="true" />
                <h2 className="font-display text-[15px] font-bold text-slate-950">
                  {flow.title}
                </h2>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`text-[13px] font-semibold tabular-nums ${
                    summary.hasHold
                      ? 'text-amber-900'
                      : summary.approvedCount === 5
                      ? 'text-emerald-800'
                      : 'text-slate-800'
                  }`}
                >
                  {summary.label}
                </span>
              </div>
              <span className="text-xs font-medium text-slate-700">
                Select one chamber below to inspect its work
              </span>
            </div>

            <div
              role="tablist"
              aria-label={`${flow.title} chambers`}
              className="grid grid-cols-1 border-b border-slate-300 bg-white sm:grid-cols-5 sm:divide-x sm:divide-slate-300"
            >
              {flow.chambers.map((chamberId) => {
                const def = CHAMBER_DEFINITIONS[chamberId];
                const runtime = state.chambers[chamberId];
                const isSelected = selectedChamber === chamberId;
                const chamberAdapter = getChamberModuleAdapter(moduleRegistry, chamberId);
                const statusLabel = getChamberStatusText(state, chamberId, chamberAdapter);
                const startAllowed = canStartChamber(state, chamberId, { adapter: chamberAdapter });

                return (
                  <button
                    key={chamberId}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectChamber(chamberId)}
                    className={`flex flex-col items-start justify-between gap-1.5 border-b-[3px] px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-900 ${
                      isSelected
                        ? 'border-blue-900 bg-blue-50'
                        : 'border-transparent hover:bg-slate-100/80'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-mono text-[13px] font-bold text-slate-950">
                        {def.id}
                      </span>
                      <StatusText
                        status={runtime.status}
                        label={statusLabel}
                        canStart={startAllowed}
                        compact
                      />
                    </div>
                    <div
                      className={`text-[13px] ${
                        isSelected ? 'font-semibold text-slate-950' : 'font-medium text-slate-800'
                      }`}
                    >
                      {def.name}
                    </div>
                  </button>
                );
              })}
            </div>

            <ChamberWorkspace
              state={state}
              chamberId={selectedChamber}
              adapter={getChamberModuleAdapter(moduleRegistry, selectedChamber)}
              onStart={onStart}
              onRetry={onRetry}
              onOpenDisapprove={onOpenDisapprove}
              onUpdateDisapproveDraft={onUpdateDisapproveDraft}
              onConfirmDisapprove={onConfirmDisapprove}
              onRestartLeg={onRestartLeg}
              onApprove={onApprove}
              onSelectTab={onSelectTab}
              onChangeVoyantUrl={onChangeVoyantUrl}
              onPingVoyant={onPingVoyant}
              onUpdatePostingDraft={onUpdatePostingDraft}
              onAdmitPosting={onAdmitPosting}
              onUpdateScoutCriteria={onUpdateScoutCriteria}
              onUpdateManualJobIngressDraft={onUpdateManualJobIngressDraft}
              onA3StatusLoaded={onA3StatusLoaded}
        b1DecoupleDraft={b1DecoupleDraft}
        b1ServerStatus={b1ServerStatus}
      b2ServerStatus={b2ServerStatus}
        onUpdateB1DecoupleDraft={onUpdateB1DecoupleDraft}
        onLoadB1Lineage={onLoadB1Lineage}
        onB1StatusLoaded={onB1StatusLoaded}
      onB2StatusLoaded={onB2StatusLoaded}
            />
          </section>
        );
      })}
    </div>
  );
}
