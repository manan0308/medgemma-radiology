import React from 'react';
import { Icon } from './Icon';
import { useStore } from '../store/useStore';
import { modalityAbbr, relativeTime } from '../lib/format';
import { Picture } from './Viewer';

export default function GalleryStrip() {
  const {
    files,
    selectedFileId,
    priorFileId,
    selectFile,
    comparisonTarget,
    removeFile,
    comparisonMode,
    uploading,
  } = useStore();
  if (!files.length) return null;
  return (
    <div
      className="gallery hairline-t px-4 py-3 flex items-center gap-3 shrink-0"
      style={{ background: 'var(--panel)' }}
    >
      <div className="eyebrow shrink-0 mr-1">
        Series · {files.length}
        {comparisonMode && <p className="mt-1">Pick {comparisonTarget === 'prior' ? 'A' : 'B'}</p>}
      </div>
      {files.map((f) => {
        const isCurrent = f.id === selectedFileId;
        const isPrior = comparisonMode && f.id === priorFileId;
        return (
          <div
            key={f.id}
            className="group shrink-0 relative rounded-md overflow-hidden text-left"
            style={{
              width: 140,
              border:
                '1px solid ' + (isCurrent ? 'var(--accent)' : isPrior ? 'var(--accent-ink)' : 'var(--line)'),
              boxShadow: isCurrent ? '0 0 0 3px var(--accent-soft)' : 'none',
            }}
          >
            <button
              className="w-full block text-left"
              aria-label={'Select ' + f.name}
              onClick={() => selectFile(f.id, comparisonMode ? comparisonTarget : 'current')}
            >
              <div className="thumbnail w-full h-[72px] film">
                <Picture file={f} frame={Math.floor(f.study.frames / 2)} thumbnail />
              </div>
              <div className="px-2 py-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] text-muted">{modalityAbbr(f.modality)}</span>
                  <span className="text-[9px] text-faint">
                    {f.entry ? f.entry.source : relativeTime(f.timestamp)}
                  </span>
                </div>
                <div className="text-[11px] truncate text-ink">{f.name}</div>
              </div>
              {(isCurrent || isPrior) && (
                <span
                  className="absolute top-1 left-1 px-1.5 py-0.5 rounded-sm font-mono text-[9px]"
                  style={{
                    background: isCurrent ? 'var(--accent)' : 'var(--accent-ink)',
                    color: 'var(--panel)',
                  }}
                >
                  {comparisonMode ? (isCurrent ? 'B' : 'A') : 'ACTIVE'}
                </span>
              )}
            </button>
            <button
              disabled={uploading}
              aria-label={'Close ' + f.name}
              onClick={() => removeFile(f.id)}
              className="gallery-close absolute top-0 right-0 flex items-center justify-center"
            >
              <Icon name="x" size={13} />
            </button>
          </div>
        );
      })}
      <span className="grow-1" />
      <p className="text-xs text-muted gallery-tip">
        Choose a series
        <br />
        to open it {comparisonMode ? 'in ' + (comparisonTarget === 'prior' ? 'A' : 'B') : 'here'}.
      </p>
    </div>
  );
}
