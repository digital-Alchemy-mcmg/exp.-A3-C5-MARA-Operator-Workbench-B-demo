import { EntryMode } from '../types/mara';

interface TopBarProps {
  entryMode: EntryMode;
  onSelectEntryMode: (mode: EntryMode) => void;
}

export function TopBar({ entryMode, onSelectEntryMode }: TopBarProps) {
  return (
    <header className="border-b border-slate-300 bg-white shadow-xs">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-6 py-3.5">
        <div className="flex items-baseline gap-2.5 whitespace-nowrap shrink-0">
          <span className="font-display text-lg font-bold tracking-tight text-slate-950">
            MARA
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span className="text-[13px] font-medium text-slate-700">Operator session</span>
        </div>

        <nav
          aria-label="Entry route"
          className="flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 p-1"
        >
          <button
            type="button"
            onClick={() => onSelectEntryMode('supplied_job')}
            className={`rounded-md px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 whitespace-nowrap shrink-0 ${
              entryMode === 'supplied_job'
                ? 'bg-white text-slate-950 shadow-xs ring-1 ring-slate-300'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950'
            }`}
          >
            Start with supplied job
          </button>
          <button
            type="button"
            onClick={() => onSelectEntryMode('scout')}
            className={`rounded-md px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 whitespace-nowrap shrink-0 ${
              entryMode === 'scout'
                ? 'bg-white text-slate-950 shadow-xs ring-1 ring-slate-300'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950'
            }`}
          >
            Start with Scout
          </button>
        </nav>
      </div>
    </header>
  );
}
