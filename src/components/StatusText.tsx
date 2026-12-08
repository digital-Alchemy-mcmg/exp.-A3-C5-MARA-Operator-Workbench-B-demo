import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  Lock,
  PauseCircle,
  XCircle,
} from 'lucide-react';
import { getStatusLabel } from '../engine/workflowEngine';
import { ChamberStatus } from '../types/mara';

interface StatusTextProps {
  status: ChamberStatus;
  label?: string;
  canStart?: boolean;
  compact?: boolean;
}

export function StatusText({ status, label, canStart = false, compact = false }: StatusTextProps) {
  const displayLabel = label ?? getStatusLabel(status);
  const isBlockedReady = status === 'ready' && !canStart;

  const colorMap: Record<ChamberStatus, string> = {
    waiting: 'text-slate-600',
    ready: isBlockedReady ? 'text-slate-700' : 'text-blue-900',
    running: 'text-blue-800',
    hung: 'text-amber-900',
    awaiting_approval: 'text-slate-950',
    held: 'text-amber-900',
    rejected: 'text-red-800',
    checkin_failed: 'text-red-800',
    approved: 'text-emerald-800',
    bypassed: 'text-slate-700',
  };

  const renderIcon = () => {
    const cls = compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0';
    switch (status) {
      case 'approved':
        return <CheckCircle2 className={cls} aria-hidden="true" />;
      case 'running':
        return <Loader2 className={`${cls} animate-spin`} aria-hidden="true" />;
      case 'ready':
        return isBlockedReady ? (
          <Clock className={cls} aria-hidden="true" />
        ) : (
          <Circle className={cls} aria-hidden="true" />
        );
      case 'awaiting_approval':
        return <Clock className={cls} aria-hidden="true" />;
      case 'held':
      case 'hung':
        return <AlertTriangle className={cls} aria-hidden="true" />;
      case 'rejected':
      case 'checkin_failed':
        return <XCircle className={cls} aria-hidden="true" />;
      case 'bypassed':
        return <PauseCircle className={cls} aria-hidden="true" />;
      case 'waiting':
      default:
        return <Lock className={cls} aria-hidden="true" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold ${
        compact ? 'text-xs text-left leading-snug' : 'text-[14px] whitespace-nowrap'
      } ${colorMap[status]}`}
    >
      {renderIcon()}
      <span>{displayLabel}</span>
    </span>
  );
}
