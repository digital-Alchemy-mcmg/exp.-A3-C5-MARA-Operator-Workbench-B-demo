import { ChamberId, ChamberRuntime } from '../../types/mara';
import {
  ModuleOutputRenderer,
  ModuleRuntimeStatusNotices,
  RunningModuleProgressCard,
} from './ModuleOutputRenderer';

interface FactoryViewsProps {
  chamberId: ChamberId;
  runtime: ChamberRuntime;
  isModuleConnected: boolean;
}

export function FactoryViews({ chamberId, runtime, isModuleConnected }: FactoryViewsProps) {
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
      emptyDescription="No Résumé Factory service is connected. Fields remain empty until a connected runner returns data."
    />
  );
}
