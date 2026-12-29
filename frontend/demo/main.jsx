import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Icon } from '../src/components/Icon';
import { renderReport } from '../src/lib/format';
import '../src/index.css';
import './style.css';

const BASELINE = 20;
const FOLLOW_UP = 26;

// One drawing unit represents 0.5 mm. Both views use the same scale.
function Phantom({ title, diameter, marked }) {
  return (
    <figure className="film rounded-lg overflow-hidden">
      <figcaption className="flex justify-between px-4 pt-3 text-sm">
        {title} <span className="font-mono">{diameter} mm</span>
      </figcaption>
      <svg viewBox="0 0 320 250" role="img" aria-label={title + ' with a ' + diameter + ' mm target'}>
        <defs>
          <radialGradient id={title}>
            <stop stopColor="#969ca2" />
            <stop offset=".88" stopColor="#5c656e" />
            <stop offset="1" stopColor="#434952" />
          </radialGradient>
        </defs>
        <circle cx="160" cy="122" r="109" fill={'url(#' + title + ')'} stroke="#afb6bd" strokeWidth="3" />
        <circle cx="160" cy="122" r="102" fill="none" stroke="#3b4249" strokeWidth="3" />
        {[0,1,2,3,4,5].map((i) => (
          <circle key={i} cx={160 + Math.cos(i * Math.PI / 3) * 76}
            cy={122 + Math.sin(i * Math.PI / 3) * 76} r="13"
            fill={'hsl(207, 4%, ' + (18 + 13 * i) + '%)'} stroke="#5e6771" />
        ))}
        <circle cx="143" cy="122" r={diameter} fill="#e1e6ea" />
        {marked && <g fill="none" stroke="#63e9e2" strokeWidth="2">
          <circle cx="143" cy="122" r={diameter} />
          <path d={'M' + (143 - diameter) + ' 122h' + 2 * diameter} stroke="#006a69" />
        </g>}
        <path d="M260 215v5h40v-5" stroke="#ddd" strokeWidth="1.5" fill="none" />
        <text x="280" y="235" textAnchor="middle" fill="#ddd" fontSize="10">20 mm</text>
      </svg>
    </figure>
  );
}

function Demo() {
  const [diameter, setDiameter] = useState(FOLLOW_UP);
  const [plain, setPlain] = useState(true);
  const [marked, setMarked] = useState(true);
  const difference = diameter - BASELINE;
  const percent = Math.abs(difference) * 100 / BASELINE;
  const change = difference === 0 ? 'unchanged' : difference > 0 ? 'larger' : 'smaller';
  const summary = difference === 0 ? 'the same size' : percent + '% ' + change;
  const report = plain
    ? '### What changed?\nThe bright circle near the middle is **' + summary +
      '** in the second picture. It measured ' + BASELINE + ' mm across before and ' + diameter +
      ' mm across afterward.\n### What stayed the same?\nThe six circles around the edge are fixed references. Both pictures use the same scale.'
    : '### Technique\nPaired synthetic phantom views at 0.5 mm per drawing unit.\n### Interval comparison\n' +
      '- Baseline diameter **' + BASELINE + ' mm**\n- Follow-up diameter **' + diameter +
      ' mm**\n- Absolute difference **' + Math.abs(difference) +
      ' mm**\n### Impression\nTarget diameter is **' + (difference ? summary : 'unchanged') + '**.';
  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-8 py-5">
      <header className="flex items-center gap-2 pb-4 hairline">
        <Icon name="logo" size={24} className="text-accent" />
        <span className="font-display text-2xl">MedGamma</span>
        <a className="ml-auto text-sm underline underline-offset-4" href="https://github.com/manan0308/medgemma-radiology">
          View source
        </a>
      </header>
      <div className="mt-8 mb-6">
        <div className="eyebrow mb-2">Synthetic demo · No uploads or AI inference</div>
        <h1 className="font-display text-3xl sm:text-4xl">Compare two studies</h1>
        <p className="text-muted mt-2">
          Change the target diameter and see the same measurement in two writing styles.
          The shapes and sample reports are generated in your browser.
        </p>
      </div>
      <section className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-2 sm:gap-4">
            <Phantom title="Baseline" diameter={BASELINE} marked={marked} />
            <Phantom title="Follow-up" diameter={diameter} marked={marked} />
          </div>
          <div className="surface p-4 mt-4">
            <label htmlFor="diameter" className="flex justify-between items-center font-medium gap-2">
              Follow-up diameter <output className="font-mono">{diameter} mm</output>
            </label>
            <input id="diameter" type="range" className="w-full my-3" min="8" max="36" value={diameter}
              onChange={(e) => setDiameter(Number(e.target.value))} />
            <div className="flex items-center justify-between text-sm gap-3">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={marked} onChange={(e) => setMarked(e.target.checked)} />
                Show measurements
              </label>
              <button className="btn btn-sm" onClick={() => { setDiameter(FOLLOW_UP); setMarked(true); setPlain(true); }}>Reset</button>
            </div>
          </div>
        </div>
        <article className="surface p-5">
          <div className="eyebrow mb-3">Sample report</div>
          <div className="flex gap-1 mb-5">
            {['Plain English', 'Technical'].map((label, i) => (
              <button key={label} className={'btn ' + (plain === !i ? 'btn-primary' : '')}
                aria-pressed={plain === !i} onClick={() => setPlain(!i)}>{label}</button>
            ))}
          </div>
          <div className="report text-base" aria-live="polite" dangerouslySetInnerHTML={{ __html: renderReport(report) }} />
        </article>
      </section>
      <footer className="mt-6 pt-4 hairline-t text-sm text-muted">
        Educational demonstration only. The drawings represent a test object. The reports use templates and cannot guide medical decisions.
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Demo />);
