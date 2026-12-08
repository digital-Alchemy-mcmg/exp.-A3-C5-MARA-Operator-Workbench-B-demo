import {
  A3ServerStatus,
  AdmittedPosting,
  ChamberId,
  ChamberRuntime,
  EntryMode,
  ManualJobIngressDraft,
  ScoutSearchCriteria,
} from '../../types/mara';
import {
  ModuleOutputRenderer,
  ModuleRuntimeStatusNotices,
  RunningModuleProgressCard,
} from './ModuleOutputRenderer';

interface ScoutViewsProps {
  chamberId: ChamberId;
  runtime: ChamberRuntime;
  entryMode: EntryMode;
  isBypassed: boolean;
  isModuleConnected: boolean;
  admittedPosting: AdmittedPosting | null;
  scoutCriteria: ScoutSearchCriteria;
  manualJobIngressDraft: ManualJobIngressDraft;
  a3ServerStatus: A3ServerStatus | null;
  onUpdateScoutCriteria: (patch: Partial<ScoutSearchCriteria>) => void;
  onUpdateManualJobIngressDraft: (patch: Partial<ManualJobIngressDraft>) => void;
}

export function ScoutViews({
  chamberId,
  runtime,
  entryMode,
  isBypassed,
  isModuleConnected,
  admittedPosting,
  scoutCriteria,
  manualJobIngressDraft,
  a3ServerStatus,
  onUpdateScoutCriteria,
  onUpdateManualJobIngressDraft,
}: ScoutViewsProps) {
  if (isBypassed) {
    if (entryMode === 'scout' && (chamberId === 'A1' || chamberId === 'A2')) {
      return (
        <div className="rounded-lg border border-slate-300 bg-white p-6 text-[15px] text-slate-800 shadow-xs">
          <p className="font-semibold text-slate-950">
            Disconnected — Replaced by Manual Job Ingress
          </p>
          <p className="mt-1.5 leading-relaxed">
            {chamberId} is bypassed in Manual Job Ingress mode. Open{' '}
            <span className="font-mono font-semibold text-slate-950">
              A3 Evidence processing
            </span>{' '}
            to submit raw posting text directly without forging an A1 Disk or A2 retrieval receipt.
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-lg border border-slate-300 bg-white p-6 text-[15px] text-slate-800 shadow-xs">
        <p className="font-semibold text-slate-950">Bypassed — operator supplied job</p>
        <p className="mt-1.5 leading-relaxed">
          {admittedPosting ? (
            <>
              Posting <span className="font-mono font-semibold text-slate-950">{admittedPosting.jobId}</span>{' '}
              ({admittedPosting.title} at {admittedPosting.organization}) was admitted to MARA B1.
            </>
          ) : (
            'An operator-supplied posting was admitted directly to MARA B1.'
          )}{' '}
          Switch to &ldquo;Start with Scout&rdquo; in the top bar to open Manual Job Ingress at A3.
        </p>
      </div>
    );
  }

  if (chamberId === 'A1') {
    const isEditable =
      runtime.status === 'ready' ||
      runtime.status === 'waiting' ||
      runtime.status === 'hung';

    if (isEditable) {
      return (
        <div className="space-y-4">
          <ModuleRuntimeStatusNotices runtime={runtime} />

          <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-950">
                A1 Tab 03 search-scope parameters &amp; Disk identifiers
              </h3>
              <p className="mt-0.5 text-[13px] text-slate-700">
                Compiles a Certified A1 Disk (<span className="font-mono">compile_certified_a1_disk</span>). Enter required SOC, NAICS, and ZIP codes to enable Start. INV-A01 rejects title fields; INV-A02 enforces candidate-blind isolation.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="a1-soc-code"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  SOC code <span className="text-red-800">*</span>
                </label>
                <input
                  id="a1-soc-code"
                  type="text"
                  value={scoutCriteria.socCode}
                  onChange={(e) => onUpdateScoutCriteria({ socCode: e.target.value })}
                  placeholder="e.g. 43-9021"
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-naics-code"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  NAICS code <span className="text-red-800">*</span>
                </label>
                <input
                  id="a1-naics-code"
                  type="text"
                  value={scoutCriteria.naicsCode}
                  onChange={(e) => onUpdateScoutCriteria({ naicsCode: e.target.value })}
                  placeholder="e.g. 518210"
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-zip-code"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  ZIP code <span className="text-red-800">*</span>
                </label>
                <input
                  id="a1-zip-code"
                  type="text"
                  value={scoutCriteria.zipCode}
                  onChange={(e) => onUpdateScoutCriteria({ zipCode: e.target.value })}
                  placeholder="e.g. 48393"
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-soc-alternative"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  SOC alternative (optional)
                </label>
                <input
                  id="a1-soc-alternative"
                  type="text"
                  value={scoutCriteria.socAlternative}
                  onChange={(e) => onUpdateScoutCriteria({ socAlternative: e.target.value })}
                  placeholder="e.g. 15-1299"
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-naics-alternative"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  NAICS alternative (optional)
                </label>
                <input
                  id="a1-naics-alternative"
                  type="text"
                  value={scoutCriteria.naicsAlternative}
                  onChange={(e) => onUpdateScoutCriteria({ naicsAlternative: e.target.value })}
                  placeholder="e.g. 541690"
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-anti-pattern"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  Anti-pattern (optional)
                </label>
                <input
                  id="a1-anti-pattern"
                  type="text"
                  value={scoutCriteria.antiPattern}
                  onChange={(e) => onUpdateScoutCriteria({ antiPattern: e.target.value })}
                  placeholder="null when empty"
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-max-miles"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  Max miles (&gt; 0)
                </label>
                <input
                  id="a1-max-miles"
                  type="text"
                  inputMode="numeric"
                  value={scoutCriteria.maxMiles}
                  onChange={(e) => onUpdateScoutCriteria({ maxMiles: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-min-run"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  Min run (&gt;= 1)
                </label>
                <input
                  id="a1-min-run"
                  type="text"
                  inputMode="numeric"
                  value={scoutCriteria.minRun}
                  onChange={(e) => onUpdateScoutCriteria({ minRun: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="a1-max-run"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  Max run (&lt;= 25)
                </label>
                <input
                  id="a1-max-run"
                  type="text"
                  inputMode="numeric"
                  value={scoutCriteria.maxRun}
                  onChange={(e) => onUpdateScoutCriteria({ maxRun: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 border-t border-slate-200 pt-3">
              <input
                id="a1-collect-anti-pattern"
                type="checkbox"
                checked={scoutCriteria.collectAllCriteriaForAntiPattern}
                onChange={(e) =>
                  onUpdateScoutCriteria({
                    collectAllCriteriaForAntiPattern: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-slate-400 text-blue-900 focus:ring-blue-900"
              />
              <label
                htmlFor="a1-collect-anti-pattern"
                className="text-[13px] font-medium text-slate-800"
              >
                Collect all criteria for anti-pattern (Tab 03 boolean)
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="a1-disk-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Disk ID
                </label>
                <input
                  id="a1-disk-id"
                  type="text"
                  value={scoutCriteria.diskId}
                  onChange={(e) => onUpdateScoutCriteria({ diskId: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-400 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-950 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
              <div>
                <label
                  htmlFor="a1-cartridge-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Cartridge ID
                </label>
                <input
                  id="a1-cartridge-id"
                  type="text"
                  value={scoutCriteria.cartridgeId}
                  onChange={(e) => onUpdateScoutCriteria({ cartridgeId: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-400 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-950 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
              <div>
                <label
                  htmlFor="a1-payload-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Payload ID
                </label>
                <input
                  id="a1-payload-id"
                  type="text"
                  value={scoutCriteria.payloadId}
                  onChange={(e) => onUpdateScoutCriteria({ payloadId: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-400 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-950 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
              <div>
                <label
                  htmlFor="a1-assigned-agent"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Assigned Agent ID (optional)
                </label>
                <input
                  id="a1-assigned-agent"
                  type="text"
                  value={scoutCriteria.assignedAgentId}
                  onChange={(e) => onUpdateScoutCriteria({ assignedAgentId: e.target.value })}
                  placeholder="null when empty"
                  className="mt-1 w-full rounded-md border border-slate-400 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (runtime.status === 'running') {
      return <RunningModuleProgressCard runtime={runtime} />;
    }

    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h3 className="text-[15px] font-semibold text-slate-950">
            Submitted Tab 03 parameters &amp; Disk identifiers
          </h3>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
              <dt className="font-medium text-slate-700">SOC code / alt</dt>
              <dd className="font-mono font-semibold text-slate-950">
                {scoutCriteria.socCode.trim() || '—'}
                {scoutCriteria.socAlternative.trim() ? ` / ${scoutCriteria.socAlternative.trim()}` : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
              <dt className="font-medium text-slate-700">NAICS code / alt</dt>
              <dd className="font-mono font-semibold text-slate-950">
                {scoutCriteria.naicsCode.trim() || '—'}
                {scoutCriteria.naicsAlternative.trim()
                  ? ` / ${scoutCriteria.naicsAlternative.trim()}`
                  : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
              <dt className="font-medium text-slate-700">ZIP code &amp; radius</dt>
              <dd className="font-mono font-semibold text-slate-950">
                {scoutCriteria.zipCode.trim() || '—'} · {scoutCriteria.maxMiles || '20'} mi
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-200 pb-1.5">
              <dt className="font-medium text-slate-700">Run bounds (min / max)</dt>
              <dd className="font-mono font-semibold text-slate-950">
                {scoutCriteria.minRun || '5'} / {scoutCriteria.maxRun || '15'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium text-slate-700">Disk / Cartridge / Payload</dt>
              <dd className="font-mono text-xs font-semibold text-slate-950">
                {scoutCriteria.diskId || 'DISK-RUN1'} · {scoutCriteria.cartridgeId || 'CART-RUN1'} ·{' '}
                {scoutCriteria.payloadId || 'PAY-RUN1'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium text-slate-700">Assigned agent</dt>
              <dd className="font-mono text-xs text-slate-900">
                {scoutCriteria.assignedAgentId.trim() || 'null'}
              </dd>
            </div>
          </dl>
        </div>

        <ModuleOutputRenderer
          runtime={runtime}
          emptyTitle="No A1 Certified Disk returned"
          emptyDescription="A1 requires Mara/A/a1/a1_scout_compile.py via /api/chambers/a1/compile."
        />
      </div>
    );
  }

  if (chamberId === 'A3') {
    if (runtime.status === 'running') {
      return <RunningModuleProgressCard runtime={runtime} />;
    }

    const isEditable =
      runtime.status === 'ready' ||
      runtime.status === 'waiting' ||
      runtime.status === 'hung';

    if (isEditable) {
      return (
        <div className="space-y-4">
          <ModuleRuntimeStatusNotices runtime={runtime} />

          {!a3ServerStatus && (
            <div className="rounded-md border border-slate-300 bg-white px-4 py-3 text-[13px] font-medium text-slate-700">
              Checking A3 Python bridge and source SHA-256 integrity (/api/chambers/a3/status)...
            </div>
          )}

          {a3ServerStatus && !a3ServerStatus.ok && (
            <div
              role="alert"
              className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-950"
            >
              A3 Python bridge verification failed (Python runtime or source SHA-256 check failed). A3 Start remains disabled.
            </div>
          )}

          <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-950">
                Manual Job Ingress
              </h3>
              <p className="mt-0.5 text-[13px] text-slate-700">
                Paste verbatim job posting text (<span className="font-mono">OPERATOR_SUPPLIED_TEXT</span>). A1 Search setup and A2 Runner dispatch are bypassed (<span className="font-mono">disk_id=null</span>, <span className="font-mono">dispatch_id=null</span>). Omitted optional fields remain literal <span className="font-mono">null</span>.
              </p>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="a3-raw-posting"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  raw_posting <span className="text-red-800">*</span>
                </label>
                <textarea
                  id="a3-raw-posting"
                  rows={6}
                  value={manualJobIngressDraft.rawPosting}
                  onChange={(e) =>
                    onUpdateManualJobIngressDraft({ rawPosting: e.target.value })
                  }
                  placeholder="Paste verbatim job posting text..."
                  className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label
                    htmlFor="a3-company"
                    className="block text-[13px] font-semibold text-slate-800"
                  >
                    company (optional)
                  </label>
                  <input
                    id="a3-company"
                    type="text"
                    value={manualJobIngressDraft.company}
                    onChange={(e) =>
                      onUpdateManualJobIngressDraft({ company: e.target.value })
                    }
                    placeholder="null when omitted"
                    className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="a3-title"
                    className="block text-[13px] font-semibold text-slate-800"
                  >
                    title (optional)
                  </label>
                  <input
                    id="a3-title"
                    type="text"
                    value={manualJobIngressDraft.title}
                    onChange={(e) =>
                      onUpdateManualJobIngressDraft({ title: e.target.value })
                    }
                    placeholder="null when omitted"
                    className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="a3-location"
                    className="block text-[13px] font-semibold text-slate-800"
                  >
                    location (optional)
                  </label>
                  <input
                    id="a3-location"
                    type="text"
                    value={manualJobIngressDraft.location}
                    onChange={(e) =>
                      onUpdateManualJobIngressDraft({ location: e.target.value })
                    }
                    placeholder="null when omitted"
                    className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="a3-pay"
                    className="block text-[13px] font-semibold text-slate-800"
                  >
                    pay (optional)
                  </label>
                  <input
                    id="a3-pay"
                    type="text"
                    value={manualJobIngressDraft.pay}
                    onChange={(e) =>
                      onUpdateManualJobIngressDraft({ pay: e.target.value })
                    }
                    placeholder="null when omitted"
                    className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="a3-source-url"
                    className="block text-[13px] font-semibold text-slate-800"
                  >
                    source_url (optional)
                  </label>
                  <input
                    id="a3-source-url"
                    type="text"
                    value={manualJobIngressDraft.sourceUrl}
                    onChange={(e) =>
                      onUpdateManualJobIngressDraft({ sourceUrl: e.target.value })
                    }
                    placeholder="null when omitted"
                    className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="a3-run-id"
                    className="block text-[13px] font-semibold text-slate-800"
                  >
                    run_id (optional)
                  </label>
                  <input
                    id="a3-run-id"
                    type="text"
                    value={manualJobIngressDraft.runId}
                    onChange={(e) =>
                      onUpdateManualJobIngressDraft({ runId: e.target.value })
                    }
                    placeholder="auto-generated when omitted"
                    className="mt-1.5 w-full rounded-md border border-slate-400 bg-white px-3 py-2 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <ModuleOutputRenderer
        runtime={runtime}
        emptyTitle="No A3 Evidence Processing output returned"
        emptyDescription="A3 requires Mara/A/a3/a3_evidence_processor.py via /api/chambers/a3/manual-submit."
      />
    );
  }

  if (runtime.status === 'running') {
    return <RunningModuleProgressCard runtime={runtime} />;
  }

  if (
    runtime.status === 'waiting' ||
    runtime.status === 'ready' ||
    runtime.status === 'hung'
  ) {
    return (
      <div className="space-y-4">
        <ModuleRuntimeStatusNotices runtime={runtime} />
        <div className="rounded-lg border border-slate-300 bg-white p-6 shadow-xs">
          <p className="text-[15px] font-semibold text-slate-950">
            {runtime.status === 'hung'
              ? `${chamberId} runner stalled — awaiting Retry`
              : !isModuleConnected
              ? `${chamberId} — Not connected`
              : `${chamberId} has not run yet`}
          </p>
          <p className="mt-1.5 text-sm text-slate-700">
            {!isModuleConnected
              ? `No computational module is connected for ${chamberId} yet. Start remains disabled.`
              : `${chamberId} awaiting execution.`}
          </p>
        </div>
      </div>
    );
  }

  return (
    <ModuleOutputRenderer
      runtime={runtime}
      emptyTitle={`No ${chamberId} output returned`}
      emptyDescription="No Scout runner service is connected. Fields remain empty until a connected runner returns data."
    />
  );
}
