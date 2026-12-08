import { AlertTriangle, CheckCircle2, Globe, Search } from 'lucide-react';
import {
  AdmittedPosting,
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
}: MaraViewsProps) {
  if (chamberId === 'B1') {
    const hasCompleted =
      runtime.status === 'held' ||
      runtime.status === 'awaiting_approval' ||
      runtime.status === 'approved' ||
      runtime.status === 'rejected' ||
      runtime.status === 'checkin_failed';

    return (
      <div className="space-y-5">
        <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-950">
                Session Voyant corpus URL
              </h3>
              <p className="mt-0.5 text-[13px] text-slate-700">
                Ping the corpus before starting B1. Passage verification happens later at B4.
              </p>
            </div>
            <div className="text-[13px] font-semibold">
              {voyant.status === 'checking' && (
                <span className="text-blue-900">Checking corpus...</span>
              )}
              {voyant.status === 'reachable' && (
                <span className="inline-flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Reachable
                  {voyant.documentCount !== null ? ` · ${voyant.documentCount} documents` : ''}
                  {voyant.checkedAt ? ` (${voyant.checkedAt})` : ''}
                </span>
              )}
              {voyant.status === 'unreachable' && (
                <span className="inline-flex items-center gap-1.5 text-red-800">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Unreachable — service disconnected or invalid URL
                </span>
              )}
              {voyant.status === 'unverified' && (
                <span className="text-slate-700">Not checked yet</span>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label htmlFor="voyant-corpus-url" className="sr-only">
              Voyant corpus URL
            </label>
            <div className="relative min-w-[260px] flex-1">
              <Globe
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600"
                aria-hidden="true"
              />
              <input
                id="voyant-corpus-url"
                type="url"
                value={voyant.url}
                onChange={(e) => onChangeVoyantUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-md border border-slate-400 bg-white py-2 pl-9 pr-3 font-mono text-[13px] text-slate-950 placeholder:text-slate-500 focus:border-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-900"
              />
            </div>

            <button
              type="button"
              disabled={voyant.status === 'checking'}
              onClick={onPingVoyant}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Ping corpus
            </button>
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
                  : voyant.status === 'reachable'
                  ? 'Posting admitted and corpus Reachable. Click Start above to run B1.'
                  : 'Awaiting corpus check — enter and ping a reachable Voyant corpus URL to enable Start.'}
              </div>
            )}
          </div>
        </div>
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
