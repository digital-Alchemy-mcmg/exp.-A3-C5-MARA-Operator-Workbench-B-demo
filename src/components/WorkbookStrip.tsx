import { useState } from 'react';
import { ChevronDown, ChevronUp, Cloud, HardDrive } from 'lucide-react';
import { CloudWorkbookState } from '../types/mara';

interface WorkbookStripProps {
  workbook: CloudWorkbookState;
  hasLocalUnapprovedWork: boolean;
  activeChamberId: string;
}

export function WorkbookStrip({
  workbook,
  hasLocalUnapprovedWork,
  activeChamberId,
}: WorkbookStripProps) {
  const [ledgerExpanded, setLedgerExpanded] = useState(false);

  const latestLever = workbook.controlLevers[0];
  const latestOp = workbook.agentOperations[0];
  const workbookLabel =
    workbook.connectionStatus === 'connected' ? 'Workbook: Connected' : 'Workbook: Not connected';

  return (
    <section
      aria-label="Cloud workbook status"
      className="border-b border-slate-300 bg-slate-100"
    >
      <div className="mx-auto max-w-[1400px] px-6 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-slate-900">
            <Cloud className="h-4 w-4 text-blue-900" aria-hidden="true" />
            <span>Upstairs · Cloud Workbook &amp; Shared Library</span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="font-semibold text-slate-800">{workbookLabel}</span>
            {hasLocalUnapprovedWork && (
              <>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="font-medium text-slate-700">
                  Downstairs ({activeChamberId}) holds unapproved local output
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            aria-expanded={ledgerExpanded}
            onClick={() => setLedgerExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-blue-900 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 whitespace-nowrap shrink-0"
          >
            <span>
              {ledgerExpanded
                ? 'Hide Control Levers & Agent Operations'
                : 'Inspect Control Levers & Agent Operations'}
            </span>
            {ledgerExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border border-slate-300 bg-white px-3.5 py-2.5 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Current gate</div>
            <div className="mt-0.5 font-mono text-[13px] font-semibold text-slate-950 tabular-nums">
              {workbook.currentGate}
            </div>
          </div>
          <div className="rounded-md border border-slate-300 bg-white px-3.5 py-2.5 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Approved input</div>
            <div className="mt-0.5 truncate font-mono text-[13px] font-semibold text-slate-950 tabular-nums">
              {workbook.approvedInputVersion}
            </div>
          </div>
          <div className="rounded-md border border-slate-300 bg-white px-3.5 py-2.5 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Runner status (Agent Ops)</div>
            <div className="mt-0.5 truncate text-[13px] font-semibold text-slate-950">
              {workbook.runnerStatus}
            </div>
          </div>
          <div className="rounded-md border border-slate-300 bg-white px-3.5 py-2.5 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Latest check-in</div>
            <div className="mt-0.5 truncate text-[13px] font-medium text-slate-900 tabular-nums">
              {workbook.latestApprovedCheckIn}
            </div>
          </div>
        </div>

        {!ledgerExpanded && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-700">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-900">Control Levers:</span>
              <span>
                {latestLever
                  ? `[${latestLever.chamberId}] ${latestLever.action} — ${latestLever.gateStatus}`
                  : 'None'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-900">Agent Operations:</span>
              <span>
                {latestOp ? `[${latestOp.chamberId}] ${latestOp.receipt}` : 'None'}
              </span>
              {latestOp && (
                <>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                    <HardDrive className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                    Payload: {latestOp.payloadLocation}
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {ledgerExpanded && (
          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-md border border-slate-300 bg-white p-3.5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-[13px] font-semibold text-slate-950">
                  Control Levers (Operator actions &amp; gate status)
                </span>
                <span className="font-mono text-xs font-medium text-slate-600 tabular-nums">
                  {workbook.controlLevers.length} entries
                </span>
              </div>
              {workbook.controlLevers.length === 0 ? (
                <p className="mt-3 text-xs text-slate-700">No entries recorded in this session.</p>
              ) : (
                <div className="mt-2.5 max-h-44 space-y-2 overflow-y-auto pr-1">
                  {workbook.controlLevers.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 text-[13px] last:border-b-0 last:pb-0"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-950">
                          {entry.chamberId}
                        </span>{' '}
                        <span className="text-slate-900">{entry.action}</span>
                        <div className="text-xs text-slate-700">
                          Gate: {entry.gateStatus} · {entry.version}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-slate-600 tabular-nums">
                        {entry.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-md border border-slate-300 bg-white p-3.5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-[13px] font-semibold text-slate-950">
                  Agent Operations (Dispatch &amp; execution receipts)
                </span>
                <span className="font-mono text-xs font-medium text-slate-600 tabular-nums">
                  {workbook.agentOperations.length} entries
                </span>
              </div>
              {workbook.agentOperations.length === 0 ? (
                <p className="mt-3 text-xs text-slate-700">No entries recorded in this session.</p>
              ) : (
                <div className="mt-2.5 max-h-44 space-y-2 overflow-y-auto pr-1">
                  {workbook.agentOperations.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2 text-[13px] last:border-b-0 last:pb-0"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-950">
                          {entry.chamberId}
                        </span>{' '}
                        <span className="text-slate-900">{entry.receipt}</span>
                        <div className="text-xs text-slate-700">
                          {entry.runner} · Payload: {entry.payloadLocation}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-slate-600 tabular-nums">
                        {entry.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
