import React from 'react';
import { Icon } from './Icon';
import { useStore } from '../store/useStore';
import { relativeTime, modalityAbbr } from '../lib/format';

export default function History() {
  const { history, clearHistory, selectFile, files, setActivePane } = useStore();
  const list = history.map((id) => files.find((f) => f.id === id)).filter(Boolean);
  if (!list.length)
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center p-6">
        <div className="surface max-w-lg p-6 text-center">
          <div className="eyebrow mb-2">History</div>
          <h1 className="font-display text-3xl leading-tight mb-2">No recent scans.</h1>
          <p className="text-sm text-muted leading-relaxed">
            Scans opened in this tab will appear here until you close them or reload the page.
          </p>
        </div>
      </div>
    );
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-end justify-between mb-6">
          <div>
            <div className="eyebrow mb-2">History</div>
            <h1 className="font-display text-4xl leading-none">Past scans</h1>
            <p className="text-sm text-muted mt-2">
              Only this tab. Clearing history leaves open studies in the series strip.
            </p>
          </div>
          <button className="btn btn-sm" onClick={clearHistory}>
            Clear
          </button>
        </div>
        <div className="surface overflow-hidden">
          {list.map((f) => (
            <button
              key={f.id}
              className="w-full text-left px-4 py-3 flex items-center gap-3 hairline hover:bg-sunken"
              onClick={() => {
                selectFile(f.id);
                setActivePane('workspace');
              }}
            >
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-accent-soft text-accent-ink">
                {modalityAbbr(f.modality)}
              </span>
              <span className="flex-1 min-w-0 text-[13px]">
                {f.name}
                <small className="block text-muted">
                  {f.study.kind} · {f.entry ? f.entry.source : 'Local file'}
                </small>
              </span>
              <span className="text-[11px] font-mono text-faint">{relativeTime(f.timestamp)}</span>
              <Icon name="eye" size={13} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
