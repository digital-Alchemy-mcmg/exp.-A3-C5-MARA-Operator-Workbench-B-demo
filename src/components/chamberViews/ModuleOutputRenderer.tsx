import { AlertTriangle, GitBranch } from 'lucide-react';
import {
  ChamberOutputPreview,
  ChamberRuntime,
  ChamberTreeNode,
} from '../../types/mara';

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function formatRawPayload(payload: unknown): string {
  if (payload === null || payload === undefined) return '';
  if (typeof payload === 'string') return payload;
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
}

function TreeNodeList({ nodes, depth = 0 }: { nodes: ChamberTreeNode[]; depth?: number }) {
  return (
    <ul className={depth === 0 ? 'space-y-2' : 'mt-2 space-y-1.5 border-l border-slate-300 pl-4'}>
      {nodes.map((node) => (
        <li key={node.id} className="text-[13px] text-slate-900">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-semibold text-slate-950">{node.label}</span>
            {node.badge && (
              <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                {node.badge}
              </span>
            )}
          </div>
          {node.detail && <p className="mt-0.5 text-slate-700">{node.detail}</p>}
          {node.children && node.children.length > 0 && (
            <TreeNodeList nodes={node.children} depth={depth + 1} />
          )}
        </li>
      ))}
    </ul>
  );
}

export function PreviewBlock({ preview }: { preview: ChamberOutputPreview }) {
  if (preview.kind === 'text') {
    return (
      <div className="space-y-2">
        {preview.title && <h4 className="text-sm font-semibold text-slate-950">{preview.title}</h4>}
        <div className="whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3.5 text-[13px] leading-relaxed text-slate-900">
          {preview.text}
        </div>
      </div>
    );
  }

  if (preview.kind === 'table') {
    return (
      <div className="space-y-2">
        {preview.title && <h4 className="text-sm font-semibold text-slate-950">{preview.title}</h4>}
        <div className="overflow-x-auto rounded-md border border-slate-300">
          <table className="min-w-full divide-y divide-slate-200 text-left text-[13px]">
            <thead className="bg-slate-100 text-xs font-semibold text-slate-800">
              <tr>
                {preview.columns.map((col) => (
                  <th key={col} className="px-3 py-2 whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {preview.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(1, preview.columns.length)}
                    className="px-3 py-4 text-center text-slate-600"
                  >
                    No rows returned.
                  </td>
                </tr>
              ) : (
                preview.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {Array.isArray(row)
                      ? preview.columns.map((_, colIdx) => (
                          <td key={colIdx} className="px-3 py-2 align-top text-slate-900">
                            {formatCellValue(row[colIdx])}
                          </td>
                        ))
                      : preview.columns.map((col) => (
                          <td key={col} className="px-3 py-2 align-top text-slate-900">
                            {formatCellValue((row as Record<string, unknown>)[col])}
                          </td>
                        ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (preview.kind === 'tree') {
    return (
      <div className="space-y-2">
        {preview.title && <h4 className="text-sm font-semibold text-slate-950">{preview.title}</h4>}
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
          {preview.nodes.length === 0 ? (
            <p className="text-[13px] text-slate-600">No tree nodes returned.</p>
          ) : (
            <TreeNodeList nodes={preview.nodes} />
          )}
        </div>
      </div>
    );
  }

  if (preview.kind === 'graph') {
    return (
      <div className="space-y-3">
        {preview.title && <h4 className="text-sm font-semibold text-slate-950">{preview.title}</h4>}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-700">
              Nodes ({preview.nodes.length})
            </div>
            <ul className="mt-2 space-y-1.5 text-[13px]">
              {preview.nodes.map((node) => (
                <li key={node.id} className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-950">{node.label}</span>
                  <span className="font-mono text-xs text-slate-600">
                    {node.group ? `${node.id} · ${node.group}` : node.id}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edges ({preview.edges.length})</span>
            </div>
            <ul className="mt-2 space-y-1.5 text-[13px]">
              {preview.edges.map((edge, idx) => (
                <li key={idx} className="font-mono text-xs text-slate-900">
                  {edge.from} -&gt; {edge.to}
                  {edge.label ? ` (${edge.label})` : ''}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  if (preview.kind === 'document') {
    return (
      <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4">
        {preview.title && (
          <div className="border-b border-slate-200 pb-2">
            <h4 className="text-base font-semibold text-slate-950">{preview.title}</h4>
            {preview.subtitle && (
              <p className="mt-0.5 text-[13px] text-slate-700">{preview.subtitle}</p>
            )}
          </div>
        )}
        <div className="space-y-3">
          {preview.sections.map((section, idx) => (
            <div key={idx}>
              <h5 className="text-[13px] font-semibold text-slate-900">{section.heading}</h5>
              {Array.isArray(section.body) ? (
                <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] text-slate-800">
                  {section.body.map((item, itemIdx) => (
                    <li key={itemIdx}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-800">
                  {section.body}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {preview.title && <h4 className="text-sm font-semibold text-slate-950">{preview.title}</h4>}
      {preview.blocks.map((block, idx) => (
        <PreviewBlock key={idx} preview={block} />
      ))}
    </div>
  );
}

export function ModuleRuntimeStatusNotices({ runtime }: { runtime: ChamberRuntime }) {
  const warnings = runtime.processing.warnings;
  const blockers = runtime.verification?.blockers ?? [];

  if (warnings.length === 0 && blockers.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      {warnings.map((warning, idx) => (
        <div
          key={`warn-${idx}`}
          className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{warning}</span>
        </div>
      ))}
      {blockers.map((blocker, idx) => (
        <div
          key={`blocker-${idx}`}
          className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">Verification blocker:</span> {blocker}
          </span>
        </div>
      ))}
    </div>
  );
}

export function RunningModuleProgressCard({ runtime }: { runtime: ChamberRuntime }) {
  const { processing } = runtime;
  const isConnected = runtime.executionMode !== 'unconnected';

  return (
    <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] font-semibold text-slate-950">
          Executing {runtime.id}
          {processing.runId ? ` (${processing.runId})` : ''}...
        </p>
        <span className="font-mono text-xs text-slate-700">
          {isConnected && processing.moduleName
            ? `${processing.moduleName}${processing.moduleVersion ? ` ${processing.moduleVersion}` : ''}`
            : 'Module: Not connected'}
        </span>
      </div>

      {processing.currentStage && (
        <div className="text-[13px] text-slate-800">
          <span className="font-semibold">Current stage:</span> {processing.currentStage}
        </div>
      )}

      {processing.progress && (
        <div className="space-y-1 text-[13px] text-slate-800">
          {processing.progress.message && <p>{processing.progress.message}</p>}
          {processing.progress.percent !== null && processing.progress.percent !== undefined && (
            <div className="font-mono text-xs text-slate-700">
              Progress: {processing.progress.percent}%
            </div>
          )}
          {processing.progress.completedUnits !== null &&
            processing.progress.completedUnits !== undefined && (
              <div className="font-mono text-xs text-slate-700">
                Units: {processing.progress.completedUnits}
                {processing.progress.totalUnits !== null &&
                processing.progress.totalUnits !== undefined
                  ? ` / ${processing.progress.totalUnits}`
                  : ''}
              </div>
            )}
        </div>
      )}

      {processing.events.length > 0 && (
        <div className="border-t border-slate-200 pt-2.5">
          <div className="text-xs font-semibold text-slate-700">Execution events</div>
          <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto text-xs text-slate-800">
            {processing.events.map((evt) => (
              <li key={evt.id} className="font-mono">
                [{evt.timestamp}] {evt.stage ? `(${evt.stage}) ` : ''}
                {evt.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ModuleOutputRenderer({
  runtime,
  emptyTitle,
  emptyDescription,
}: {
  runtime: ChamberRuntime;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const egress = runtime.egress;
  const hasPayload =
    egress !== null && egress.payload !== undefined && egress.payload !== null;

  return (
    <div className="space-y-4">
      <ModuleRuntimeStatusNotices runtime={runtime} />

      {!runtime.moduleExecuted ? (
        <div className="rounded-lg border border-slate-300 bg-white p-6 shadow-xs">
          <p className="text-[15px] font-semibold text-slate-950">
            {emptyTitle ?? `${runtime.id} — no computational module connected`}
          </p>
          <p className="mt-1.5 text-sm text-slate-700">
            {emptyDescription ??
              'No computational function executed and no output was returned. Fields remain empty until a module is connected.'}
          </p>
        </div>
      ) : egress?.humanPreview ? (
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <PreviewBlock preview={egress.humanPreview} />
        </div>
      ) : hasPayload ? (
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-950">Returned payload</h4>
          <pre className="mt-2 max-h-80 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
            {formatRawPayload(egress.payload)}
          </pre>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-300 bg-white p-6 shadow-xs">
          <p className="text-[15px] font-semibold text-slate-950">
            {emptyTitle ?? `No ${runtime.id} output returned`}
          </p>
          <p className="mt-1.5 text-sm text-slate-700">
            {emptyDescription ?? 'The connected module completed without returning payload data.'}
          </p>
        </div>
      )}
    </div>
  );
}
