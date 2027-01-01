import React, { useState } from 'react';
import { Icon } from './Icon';
import { useStore } from '../store/useStore';
import { openText, TEXT_LIMIT } from '../reader/files';
import { modalityAbbr, formatBytes } from '../lib/format';

function TabBar({ value, onChange, options }) {
  return (
    <div className="flex items-center gap-0 hairline">
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            className="px-3 h-9 text-xs font-medium relative"
            style={{
              color: active ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            {o.label}
            {active && (
              <div
                className="absolute left-2 right-2 bottom-0"
                style={{ height: 2, background: 'var(--accent)' }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function AnalysisDrawer() {
  const { selected, changeFile, setActivePane, tweaks, setError } = useStore();
  const file = selected();
  const [tab, setTab] = useState('technical');
  const token = React.useRef(0);
  React.useEffect(
    () => () => {
      token.current++;
    },
    [],
  );
  if (!file) return null;
  const load = async (source) => {
    if (!source) return;
    const id = ++token.current;
    try {
      const report = await openText(source);
      if (id === token.current) changeFile(file.id, { report });
    } catch (error) {
      if (id === token.current) setError(error.message);
    }
  };
  return (
    <aside
      className="analysis-drawer shrink-0 surface flex flex-col min-h-0"
      style={{ margin: '16px 16px 16px 0', borderRadius: 10 }}
    >
      <div className="hairline px-4 py-3 flex items-start gap-3 shrink-0">
        <div className="flex-1 min-w-0">
          <div className="eyebrow mb-1">Study</div>
          <div className="font-display text-xl leading-tight">{file.name}</div>
          <div className="text-[11px] font-mono text-faint mt-1">
            {modalityAbbr(file.modality)} · {file.study.kind} · {formatBytes(file.size)}
          </div>
        </div>
      </div>
      <TabBar
        value={tab}
        onChange={setTab}
        options={[
          { id: 'technical', label: 'Details' },
          { id: 'report', label: 'Report' },
          { id: 'notes', label: 'Notes' },
        ]}
      />
      <div className="flex-1 overflow-y-auto p-5 text-sm leading-relaxed">
        {tab === 'technical' &&
          (tweaks.view === 'patient' ? (
            <p>
              This {file.entry ? 'public study' : 'local file'} contains{' '}
              {file.study.frames === 1 ? 'one image' : file.study.frames + ' images'}. You can magnify the
              image with + and drag to look around. Attach your own written report in the Report tab.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="eyebrow">Image details</div>
              <p>
                {file.study.width} × {file.study.height} pixels
                <br />
                {file.study.frames} {file.study.frames === 1 ? 'image' : 'images'}
                <br />
                {file.entry ? file.entry.source + ' · public research data' : 'Personal file in this tab'}
              </p>
              <p className="text-muted">
                Images follow stored pixel order. There is no anatomical reorientation, registration or
                physical scale correction.
              </p>
              <p className="text-xs text-muted">
                This viewer does not generate medical findings. For interpretation, consult a qualified
                clinician.
              </p>
            </div>
          ))}
        {tab !== 'technical' && (
          <div className="space-y-3">
            <p className="text-muted">
              {tab === 'report'
                ? 'Attach an existing report for this image.'
                : 'Write down questions for your next appointment.'}
            </p>
            {tab === 'report' && (
              <label className="btn btn-sm cursor-pointer">
                <Icon name="file" size={13} /> Open .txt
                <input
                  type="file"
                  accept=".txt,text/plain"
                  className="sr-only"
                  onChange={(e) => {
                    load(e.target.files[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <textarea
              className="input"
              aria-label={tab === 'report' ? 'Study report' : 'Study notes'}
              rows="11"
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              maxLength={TEXT_LIMIT}
              value={file[tab]}
              onChange={(e) => {
                token.current++;
                changeFile(file.id, { [tab]: e.target.value });
              }}
            />
          </div>
        )}
      </div>
      <div className="hairline-t px-4 py-3 flex items-center gap-2 shrink-0">
        <button className="btn btn-sm" onClick={() => setActivePane('export')}>
          <Icon name="download" size={12} />
          PDF
        </button>
        <button className="btn btn-sm btn-ghost" onClick={() => setActivePane('reports')}>
          <Icon name="compare" size={12} />
          Compare reports
        </button>
      </div>
    </aside>
  );
}
