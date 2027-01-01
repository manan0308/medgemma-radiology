import React from 'react';
import { Icon } from './Icon';
import { useStore, sameExam } from '../store/useStore';
import { modalityAbbr } from '../lib/format';
import { Film, Slice, Zoom } from './Viewer';

function Pane({ role, file, active, onActivate }) {
  return (
    <article
      className="surface mg-pane overflow-hidden flex flex-col text-left"
      style={{ boxShadow: active ? '0 0 0 2px var(--accent-soft)' : 'none' }}
    >
      <div className="mg-pane-head hairline px-3 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onActivate}
          className="flex items-center gap-2 text-left min-w-0 flex-1"
          aria-pressed={active}
          title="Choose this slot for the series strip"
        >
          <span
            className="font-mono text-[10px] px-1.5 py-0.5 rounded"
            style={{
              background: role === 'B' ? 'var(--accent)' : 'var(--accent-ink)',
              color: 'var(--panel)',
            }}
          >
            {role}
          </span>
          <span className="font-mono text-[10px] text-muted truncate">
            {modalityAbbr(file.modality)} · {file.name}
          </span>
        </button>
        <Zoom file={file} />
      </div>
      <Film file={file} />
      <Slice file={file} />
    </article>
  );
}

export default function ComparisonView() {
  const { selected, prior, comparisonTarget, setComparisonTarget, linked, linkViews, swap, setReports } =
    useStore();
  const current = selected();
  const p = prior();
  const [stacked, stack] = React.useState(false);
  if (!current || !p) return null;
  const paired = sameExam(p, current);
  const isPublic = !!(current.entry || p.entry);
  return (
    <div className="comparison flex-1 min-h-0 flex flex-col p-4 gap-4 overflow-y-auto">
      <div className="surface mg-controls px-4 py-3 flex items-center gap-4">
        <div className="compare-title">
          <div className="eyebrow">Comparison</div>
          <h1 className="font-display text-xl">
            {paired ? 'One exam, two views' : isPublic ? 'Side by side' : 'Prior vs. current'}
          </h1>
        </div>
        <div className="surface-sunken flex items-center p-0.5 rounded-md target">
          {['prior', 'current'].map((slot, i) => (
            <button
              key={slot}
              onClick={() => setComparisonTarget(slot)}
              className="px-2.5 h-7 text-xs rounded-sm"
              aria-pressed={comparisonTarget === slot}
              style={{
                background: comparisonTarget === slot ? 'var(--panel)' : 'transparent',
                color: comparisonTarget === slot ? 'var(--ink)' : 'var(--muted)',
                boxShadow: comparisonTarget === slot ? 'inset 0 0 0 1px var(--line)' : 'none',
              }}
            >
              Pick {i ? 'B' : 'A'}
            </button>
          ))}
        </div>
        <div className="grow-1" />
        <label className="link-views flex items-center gap-2 text-sm">
          <input type="checkbox" checked={linked} onChange={(e) => linkViews(e.target.checked)} />
          Link views
        </label>
        <button className="btn btn-sm swap" onClick={swap}>
          <Icon name="compare" size={13} /> Swap studies
        </button>
        <button className="btn btn-sm change-layout" onClick={() => stack(!stacked)}>
          {stacked ? 'Side by side' : 'Stacked'}
        </button>
      </div>
      <div className={'pair flex-1 grid gap-4 min-h-[280px]' + (stacked ? ' stacked' : '')}>
        <Pane
          role="A"
          file={p}
          active={comparisonTarget === 'prior'}
          onActivate={() => setComparisonTarget('prior')}
        />
        <Pane
          role="B"
          file={current}
          active={comparisonTarget === 'current'}
          onActivate={() => setComparisonTarget('current')}
        />
      </div>
      <div className="mg-caption flex items-center gap-3">
        <p className="text-xs text-muted flex-1" role="status">
          {paired
            ? 'T2 and ADC from the same public MRI. Moving either slice slider updates both images.'
            : isPublic
              ? 'These studies are independent. Do not read them as a change over time.'
              : 'A is the prior study. B is the current study. Check their order. Slices and image scales are not aligned.'}
        </p>
        {p.report && current.report && (
          <button className="btn btn-primary btn-sm" onClick={() => setReports([p.report, current.report])}>
            Compare wording
          </button>
        )}
      </div>
    </div>
  );
}
