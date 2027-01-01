import React from 'react';
import { Icon } from './Icon';
import { useStore } from '../store/useStore';
import { modalityLabel } from '../lib/format';
import { Picture } from './Viewer';

export default function PDFPreview() {
  const { selected, setError } = useStore();
  const file = selected();
  const [options, set] = React.useState({ thumbnail: true, report: true, notes: true, context: false });
  const [copied, copy] = React.useState(false);
  if (!file) return null;
  const fields = { report: 'Attached report', notes: 'Personal notes', context: 'Patient context' };
  const values = {
    ...file,
    context: [
      file.context.chief_complaint,
      file.context.age,
      file.context.sex,
      ...(file.context.history || []),
    ]
      .filter(Boolean)
      .join(' · '),
  };
  const details = Object.keys(fields).filter((key) => values[key] && options[key]);
  const summary =
    modalityLabel(file.modality) +
    ' · ' +
    file.name +
    ' · Slice ' +
    (file.frame + 1) +
    ' of ' +
    file.study.frames;
  const text = [
    'MedGamma · Study notes',
    summary,
    ...details.map((k) => fields[k] + '\n' + values[k]),
    'Personal review only. No medical interpretation provided.',
  ].join('\n\n');
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy(true);
    } catch {
      setError('Clipboard unavailable. Select the text below to copy it.');
    }
  };
  return (
    <div className="mg-export flex-1 min-h-0 flex">
      <div
        className="export-options shrink-0 flex flex-col gap-3 p-6"
        style={{ width: 260, borderRight: '1px solid var(--line)' }}
      >
        <div className="eyebrow">Export</div>
        <h1 className="font-display text-3xl leading-none">Study notes</h1>
        <p className="text-sm text-muted">
          Review the preview for identifying details before printing or copying it.
        </p>
        <div className="surface-sunken p-3 space-y-2 mt-2">
          {Object.entries({ thumbnail: 'Current slice', ...fields })
            .filter(([key]) => key === 'thumbnail' || values[key])
            .map(([key, title]) => (
              <label key={key} className="flex items-center justify-between text-xs">
                <span>{title}</span>
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={(e) => {
                    set({ ...options, [key]: e.target.checked });
                    copy(false);
                  }}
                />
              </label>
            ))}
        </div>
        <button className="btn btn-primary btn-sm mt-2" onClick={() => window.print()}>
          <Icon name="download" size={12} />
          Print / Save PDF
        </button>
        <button className="btn btn-sm" onClick={handleCopy}>
          <Icon name="file" size={12} />
          {copied ? 'Copied' : 'Copy text'}
        </button>
      </div>
      <div className="export-scroll flex-1 overflow-y-auto p-10" style={{ background: 'var(--sunken)' }}>
        <div
          className="export-sheet mx-auto bg-panel shadow-lift"
          style={{ maxWidth: 760, padding: '40px', border: '1px solid var(--line)' }}
        >
          <div className="flex items-start justify-between pb-4 hairline">
            <div className="flex items-center gap-2">
              <Icon name="logo" size={16} />
              <div className="font-display text-xl">MedGamma</div>
            </div>
            <div className="eyebrow">Study notes</div>
          </div>
          <p className="text-sm py-4">{summary}</p>
          {options.thumbnail && (
            <div className="film h-[280px]">
              <Picture file={file} thumbnail />
            </div>
          )}
          {details.map((k) => (
            <section className="py-6 hairline" key={k}>
              <h2 className="eyebrow mb-3">{fields[k]}</h2>
              <p className="text-sm whitespace-pre-wrap">{values[k]}</p>
            </section>
          ))}
          <p className="text-[11px] text-muted mt-4">
            Personal review only. No medical interpretation provided.
          </p>
        </div>
      </div>
    </div>
  );
}
