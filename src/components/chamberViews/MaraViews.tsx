import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  AdmittedPosting,
  B1DecoupleDraft,
  B1ServerStatus,
  B2ServerStatus,
  ChamberId,
  ChamberRuntime,
  PostingIntakeDraft,
  VoyantSessionState,
} from '../../types/mara';
import {
  ModuleOutputRenderer,
  ModuleRuntimeStatusNotices,
  RunningModuleProgressCard,
} from './ModuleOutputRenderer';
import B2DispatchPrepPanel from './B2DispatchPrepPanel';
import B3BindEvidencePanel from './B3BindEvidencePanel';
import B4VerifyBindingsPanel from './B4VerifyBindingsPanel';
import B5PrismSynthesisPanel from './B5PrismSynthesisPanel';

interface MaraViewsProps {
  chamberId: ChamberId;
  runtime: ChamberRuntime;
  isModuleConnected: boolean;
  voyant: VoyantSessionState;
  jobAvailable: boolean;
  postingDraft: PostingIntakeDraft;
  admittedPosting: AdmittedPosting | null;
  canAdmit: boolean;
  onChangeVoyantUrl: (url: string) => void;
  onPingVoyant: () => void;
  onUpdatePostingDraft: (patch: Partial<PostingIntakeDraft>) => void;
  onAdmitPosting: () => void;
  b1DecoupleDraft: B1DecoupleDraft;
  b1ServerStatus: B1ServerStatus | null;
  b1Runtime: ChamberRuntime;
  b2ServerStatus: B2ServerStatus | null;
  onUpdateB1DecoupleDraft: (patch: Partial<B1DecoupleDraft>) => void;
  onLoadB1Lineage: () => void;
}

export function MaraViews({
  chamberId,
  runtime,
  isModuleConnected,
  voyant,
  jobAvailable,
  postingDraft,
  admittedPosting,
  canAdmit,
  onChangeVoyantUrl,
  onPingVoyant,
  onUpdatePostingDraft,
  onAdmitPosting,
  b1DecoupleDraft,
  b1ServerStatus,
  b1Runtime,
  b2ServerStatus,
  onUpdateB1DecoupleDraft,
  onLoadB1Lineage,
}: MaraViewsProps) {
  if (chamberId === 'B1') {
    const hasCompleted =
      runtime.status === 'held' ||
      runtime.status === 'awaiting_approval' ||
      runtime.status === 'approved' ||
      runtime.status === 'rejected' ||
      runtime.status === 'checkin_failed';

    const b1DraftReady =
      b1DecoupleDraft.rawPosting.trim() !== '' &&
      b1DecoupleDraft.runId.trim() !== '' &&
      b1DecoupleDraft.targetId.trim() !== '' &&
      b1DecoupleDraft.requirementsTaxonomy.some(
        (item) =>
          item.label.trim() !== '' &&
          (item.classification === 'HARD_REQUIREMENT' || item.classification === 'SOFT_REQUIREMENT'),
      );
    const b1BridgeReady = Boolean(
      b1ServerStatus?.ok &&
        b1ServerStatus.runtimeCompatible &&
        b1ServerStatus.sourceIntegrity.commonScriptMatched &&
        b1ServerStatus.sourceIntegrity.b1ScriptMatched,
    );

    return (
      <div className="space-y-5">
        <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-950">
                B1 decouple intake
              </h3>
              <p className="mt-0.5 text-[13px] text-slate-700">
                Enter the raw posting, run and target ids, and the requirements taxonomy.
                B1 decouples the posting into tagged requirements. No Voyant corpus is used.
              </p>
            </div>
            <div className="text-[13px] font-semibold">
              {b1ServerStatus === null ? (
                <span className="text-slate-700">Bridge not probed yet</span>
              ) : b1ServerStatus.ok && b1BridgeReady ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {b1ServerStatus.pythonVersion ?? 'Python 3.12.x'} · hashes matched
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-red-800">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Bridge unavailable — check Python 3.12.3 and source hashes
                </span>
              )}
            </div>
          </div>

          <div className="mt-3">
            <button
              type="button"
              onClick={onLoadB1Lineage}
              className="rounded-md bg-blue-900 px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
            >
              Use Manual-Ingress Envelope (OPERATOR_SUPPLIED_TEXT)
            </button>
            <p className="mt-1 text-[12px] text-slate-600">
              Fills the raw posting from the admitted posting and marks the lineage as
              manual-ingress (disk_id, disk_sha256, dispatch_id null).
            </p>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="b1-raw-posting"
                className="block text-[13px] font-semibold text-slate-800"
              >
                Raw posting
              </label>
              <textarea
                id="b1-raw-posting"
                rows={4}
                value={b1DecoupleDraft.rawPosting}
                onChange={(e) => onUpdateB1DecoupleDraft({ rawPosting: e.target.value })}
                placeholder="Paste or type the raw job posting text"
                className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="b1-run-id"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  Run id
                </label>
                <input
                  id="b1-run-id"
                  type="text"
                  value={b1DecoupleDraft.runId}
                  onChange={(e) => onUpdateB1DecoupleDraft({ runId: e.target.value })}
                  placeholder="B1-RUN-01"
                  className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
              <div>
                <label
                  htmlFor="b1-target-id"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  Target id
                </label>
                <input
                  id="b1-target-id"
                  type="text"
                  value={b1DecoupleDraft.targetId}
                  onChange={(e) => onUpdateB1DecoupleDraft({ targetId: e.target.value })}
                  placeholder="B1-TGT-01"
                  className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
              <div>
                <label
                  htmlFor="b1-candidate-id"
                  className="block text-[13px] font-semibold text-slate-800"
                >
                  Candidate id (optional)
                </label>
                <input
                  id="b1-candidate-id"
                  type="text"
                  value={b1DecoupleDraft.candidateId ?? ''}
                  onChange={(e) =>
                    onUpdateB1DecoupleDraft({ candidateId: e.target.value || null })
                  }
                  placeholder="Leave blank for null"
                  className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-[13px] font-semibold text-slate-800">
                  Requirements taxonomy
                </label>
                <span className="text-[12px] text-slate-600">
                  Lineage: {b1DecoupleDraft.lineage}
                </span>
              </div>
              <div className="mt-2 space-y-2">
                {b1DecoupleDraft.requirementsTaxonomy.map((req, idx) => (
                  <div
                    key={req.requirement_id || `req-${idx}`}
                    className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      value={req.requirement_id}
                      onChange={(e) => {
                        const next = [...b1DecoupleDraft.requirementsTaxonomy];
                        next[idx] = { ...next[idx], requirement_id: e.target.value };
                        onUpdateB1DecoupleDraft({ requirementsTaxonomy: next });
                      }}
                      placeholder="req-01"
                      aria-label="Requirement id"
                      className="rounded-md border border-slate-400 bg-white px-2 py-1.5 text-[13px] sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={req.label}
                      onChange={(e) => {
                        const next = [...b1DecoupleDraft.requirementsTaxonomy];
                        next[idx] = { ...next[idx], label: e.target.value };
                        onUpdateB1DecoupleDraft({ requirementsTaxonomy: next });
                      }}
                      placeholder="Requirement label"
                      aria-label="Requirement label"
                      className="rounded-md border border-slate-400 bg-white px-2 py-1.5 text-[13px] sm:col-span-4"
                    />
                    <select
                      value={req.classification}
                      onChange={(e) => {
                        const next = [...b1DecoupleDraft.requirementsTaxonomy];
                        next[idx] = {
                          ...next[idx],
                          classification: e.target.value as 'HARD_REQUIREMENT' | 'SOFT_REQUIREMENT',
                        };
                        onUpdateB1DecoupleDraft({ requirementsTaxonomy: next });
                      }}
                      aria-label="Classification"
                      className="rounded-md border border-slate-400 bg-white px-2 py-1.5 text-[13px] sm:col-span-3"
                    >
                      <option value="HARD_REQUIREMENT">HARD_REQUIREMENT</option>
                      <option value="SOFT_REQUIREMENT">SOFT_REQUIREMENT</option>
                    </select>
                    <input
                      type="text"
                      value={req.wording ?? ''}
                      onChange={(e) => {
                        const next = [...b1DecoupleDraft.requirementsTaxonomy];
                        next[idx] = { ...next[idx], wording: e.target.value };
                        onUpdateB1DecoupleDraft({ requirementsTaxonomy: next });
                      }}
                      placeholder="Wording (optional)"
                      aria-label="Wording"
                      className="rounded-md border border-slate-400 bg-white px-2 py-1.5 text-[13px] sm:col-span-2"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = b1DecoupleDraft.requirementsTaxonomy.filter(
                          (_, i) => i !== idx,
                        );
                        onUpdateB1DecoupleDraft({ requirementsTaxonomy: next });
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-100 sm:col-span-1"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => {
                    const n = b1DecoupleDraft.requirementsTaxonomy.length + 1;
                    onUpdateB1DecoupleDraft({
                      requirementsTaxonomy: [
                        ...b1DecoupleDraft.requirementsTaxonomy,
                        {
                          requirement_id: `req-${String(n).padStart(2, '0')}`,
                          label: '',
                          classification: 'HARD_REQUIREMENT',
                          wording: '',
                        },
                      ],
                    });
                  }}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Add requirement
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs">
            {admittedPosting === null ? (
              <div>
                <div className="border-b border-slate-200 pb-3">
                  <h3 className="text-base font-semibold text-slate-950">Posting intake</h3>
                  <p className="text-[13px] text-slate-700">
                    Enter and admit a posting to assign a job ID and open B1.
                  </p>
                </div>

                <div className="mt-4 space-y-3">
                  <div>
                    <label
                      htmlFor="posting-title"
                      className="block text-[13px] font-semibold text-slate-800"
                    >
                      Job title
                    </label>
                    <input
                      id="posting-title"
                      type="text"
                      value={postingDraft.title}
                      onChange={(e) => onUpdatePostingDraft({ title: e.target.value })}
                      placeholder="Enter job title"
                      className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="posting-organization"
                      className="block text-[13px] font-semibold text-slate-800"
                    >
                      Organization
                    </label>
                    <input
                      id="posting-organization"
                      type="text"
                      value={postingDraft.organization}
                      onChange={(e) => onUpdatePostingDraft({ organization: e.target.value })}
                      placeholder="Enter organization name"
                      className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="posting-location"
                        className="block text-[13px] font-semibold text-slate-800"
                      >
                        Location (optional)
                      </label>
                      <input
                        id="posting-location"
                        type="text"
                        value={postingDraft.location}
                        onChange={(e) => onUpdatePostingDraft({ location: e.target.value })}
                        placeholder="Enter location"
                        className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="posting-compensation"
                        className="block text-[13px] font-semibold text-slate-800"
                      >
                        Compensation (optional)
                      </label>
                      <input
                        id="posting-compensation"
                        type="text"
                        value={postingDraft.compensation}
                        onChange={(e) => onUpdatePostingDraft({ compensation: e.target.value })}
                        placeholder="Enter compensation"
                        className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="posting-text"
                      className="block text-[13px] font-semibold text-slate-800"
                    >
                      Posting text
                    </label>
                    <textarea
                      id="posting-text"
                      rows={5}
                      value={postingDraft.postingText}
                      onChange={(e) => onUpdatePostingDraft({ postingText: e.target.value })}
                      placeholder="Paste or type the job posting requirements"
                      className="mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
                    />
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={!canAdmit}
                      onClick={onAdmitPosting}
                      className="rounded-md bg-blue-900 px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      Admit posting
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <div className="border-b border-slate-200 pb-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-700">
                    <span className="font-mono font-semibold text-slate-950">
                      {admittedPosting.jobId}
                    </span>
                    <span className="font-medium">{admittedPosting.location || ''}</span>
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-slate-950">
                    {admittedPosting.title}
                  </h3>
                  <p className="text-[13px] text-slate-700">
                    {admittedPosting.organization}
                    {admittedPosting.compensation ? ` · ${admittedPosting.compensation}` : ''}
                  </p>
                </div>
                <div className="mt-3 space-y-3">
                  {admittedPosting.segments.map((seg) => (
                    <div key={seg.id} className="text-[13px] leading-relaxed">
                      <div className="font-semibold text-slate-700">{seg.section}</div>
                      <p className="mt-0.5 text-slate-900">{seg.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-950">Decomposed requirements</h3>
              <p className="text-[13px] text-slate-700">
                {hasCompleted
                  ? 'Decomposition output from B1'
                  : 'Waiting for Start — will appear here once B1 runs'}
              </p>
            </div>

            {runtime.status === 'running' ? (
              <div className="mt-4">
                <RunningModuleProgressCard runtime={runtime} />
              </div>
            ) : hasCompleted ? (
              <div className="mt-4">
                <ModuleOutputRenderer
                  runtime={runtime}
                  emptyTitle="No decomposed requirements returned"
                  emptyDescription="No MARA decomposition service is connected. Fields remain empty until a connected module returns requirement clauses."
                />
              </div>
            ) : (
              <div className="mt-6 rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-[13px] text-slate-700">
                {runtime.status === 'hung'
                  ? 'Execution hung before decomposition returned. Use Retry above.'
                  : !isModuleConnected
                  ? 'B1 — Not connected. Start remains disabled.'
                  : !jobAvailable
                  ? 'Awaiting posting — enter and admit a posting first.'
                  : !b1DraftReady
                  ? 'Awaiting B1 intake — enter a raw posting, run and target ids, and at least one requirement.'
                  : !b1BridgeReady
                  ? 'Awaiting B1 bridge — the Python bridge must report Python 3.12.3 and matched source hashes.'
                  : 'B1 intake ready. Click Start above to run B1.'}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (chamberId === "B2") {
    const b2HasCompleted =
      runtime.status === "held" ||
      runtime.status === "awaiting_approval" ||
      runtime.status === "approved" ||
      runtime.status === "rejected" ||
      runtime.status === "checkin_failed";
    const b2BridgeReady = Boolean(
      b2ServerStatus?.ok &&
        b2ServerStatus.runtimeCompatible &&
        b2ServerStatus.sourceIntegrity.commonScriptMatched &&
        b2ServerStatus.sourceIntegrity.b1ScriptMatched &&
        b2ServerStatus.sourceIntegrity.b2ScriptMatched,
    );
    return (
      <div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-950">B2 target tree intake</h3>
              <p className="mt-0.5 text-[13px] text-slate-700">
                B2 builds the Parachute target tree from the sealed B1 envelope. Candidate-blind: B2 never reads raw posting text or candidate fields.
              </p>
            </div>
            <div className="text-[13px] font-semibold">
              {b2ServerStatus === null ? (
                <span className="text-slate-700">Bridge not probed yet</span>
              ) : b2ServerStatus.ok && b2BridgeReady ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-800">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                  B2 bridge connected
                </span>
              ) : (
                <span className="text-red-700">B2 bridge unavailable</span>
              )}
            </div>
          </div>
        </div>
        <div className="mt-4">
          <B2DispatchPrepPanel b1Runtime={b1Runtime} b2Runtime={runtime} b2ServerStatus={b2ServerStatus} />
        <B3BindEvidencePanel />
        <B4VerifyBindingsPanel />
        <B5PrismSynthesisPanel />
        </div>
        {b2HasCompleted ? (
          <div className="mt-4">
            <ModuleOutputRenderer
              runtime={runtime}
              emptyTitle="No target tree returned"
              emptyDescription="No MARA target-tree service is connected. Fields remain empty until a connected module returns the Parachute tree."
            />
          </div>
        ) : (
          <div className="mt-6 rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-[13px] text-slate-700">
            {runtime.status === "hung"
              ? "Execution hung before the target tree returned. Use Retry above."
              : runtime.status === "running"
                ? "B2 is building the Parachute target tree."
                : "B2 has not run yet. Start B2 from the B2 row when the gate above is green."}
          </div>
        )}
      </div>
    );
  }
  if (runtime.status === 'running') {
    return <RunningModuleProgressCard runtime={runtime} />;
  }

  const hasCompleted =
    runtime.status === 'held' ||
    runtime.status === 'awaiting_approval' ||
    runtime.status === 'approved' ||
    runtime.status === 'rejected' ||
    runtime.status === 'checkin_failed';

  if (!hasCompleted) {
    return (
      <div className="space-y-4">
        <ModuleRuntimeStatusNotices runtime={runtime} />
        <div className="rounded-lg border border-slate-300 bg-white p-6 text-sm text-slate-800 shadow-xs">
          <p className="text-[15px] font-semibold text-slate-950">
            {runtime.status === 'hung'
              ? `${chamberId} runner hung — use Retry above`
              : !isModuleConnected
              ? `${chamberId} — Not connected`
              : `${chamberId} awaiting execution`}
          </p>
          <p className="mt-1 text-slate-700">
            {!isModuleConnected
              ? `No computational module is connected for ${chamberId} yet. Start remains disabled.`
              : 'Ready to execute connected module.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <ModuleOutputRenderer
      runtime={runtime}
      emptyTitle={`No ${chamberId} output returned`}
      emptyDescription="No MARA runner service is connected. Fields remain empty until a connected runner returns data."
    />
  );
}
