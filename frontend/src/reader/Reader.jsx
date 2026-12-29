import React, { useEffect, useRef, useState } from 'react';
import { diffWordsWithSpace } from 'diff';
import Icon from '../components/Icon';
import { drawFrame, IMAGE_TYPES, openStudy, openText, TEXT_LIMIT } from './files';
import PrivateAnalysis from './PrivateAnalysis';
import { catalog, Credits, getVolume, Library } from './Library';
import './reader.css';

const LABELS = ['Earlier', 'Later'];
const INITIAL = { zoom: 100, x: 0, y: 0, brightness: 100, contrast: 100, inverted: false };
const limit = (n, a, b) => Math.min(b, Math.max(a, n));

function Range({ label, min = 20, max = 220, value, change, suffix = '%' }) {
  return <label className="range">
    <span>{label}</span>
    <input type="range" aria-label={label} min={min} max={max} value={value}
      onChange={e => change(Number(e.target.value))} />
    <output>{value}{suffix}</output>
  </label>;
}

const Study = React.forwardRef(function Study({ pane, position, changed, controls, adjust, disabled, loading, syncFrame }, ref) {
  const [study, setStudy] = useState(null);
  const [frame, setFrame] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [drag, setDrag] = useState(false);
  const input = useRef(null);
  const heading = useRef(null);
  const canvas = useRef(null);
  const pan = useRef(null);
  const token = useRef(0);
  const controller = useRef(null);
  const title = LABELS[position];
  const { zoom, x, y, brightness, contrast, inverted } = controls;

  useEffect(() => () => { token.current++; controller.current?.abort(); }, []);
  useEffect(() => () => study?.image?.close(), [study]);
  useEffect(() => {
    if (study && canvas.current) drawFrame(canvas.current, study, frame);
  }, [study, frame]);

  React.useImperativeHandle(ref, () => ({
    open(entry, reveal = true) {
      load([entry], true);
      if (reveal && window.matchMedia('(max-width: 768px)').matches) {
        heading.current?.scrollIntoView({ block: 'start' });
      }
    },
    setFrame,
    frame,
  }));

  async function load(files, fromLibrary = false) {
    if (!files.length || disabled || busy) return;
    if (files.length !== 1) { setError('Choose one file for each side.'); return; }
    const request = ++token.current;
    setBusy(true);
    loading(pane, true);
    setError('');
    setProgress(fromLibrary ? 0 : null);
    controller.current = new AbortController();
    try {
      const entry = fromLibrary ? files[0] : null;
      const file = entry ? await getVolume(entry, controller.current.signal, setProgress) : files[0];
      const result = await openStudy(file);
      if (entry) {
        result.entry = entry;
        result.limits = [0, 255];
      }
      if (request !== token.current) { result.image?.close(); return; }
      setStudy(result);
      setFrame(Math.floor(result.frames / 2));
      adjust(INITIAL, false);
      changed(pane, true, entry);
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message);
    } finally { setProgress(null); setBusy(false); loading(pane, false); }
  }

  function changeZoom(n) {
    const next = limit(n, 100, 500);
    adjust({ zoom: next, x: limit(x, (100 - next) / 2, (next - 100) / 2),
      y: limit(y, (100 - next) / 2, (next - 100) / 2) });
  }

  function moveWithKeys(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const max = (zoom - 100) / 2;
    const step = event.shiftKey ? 15 : 5;
    switch (event.key) {
      case '+': case '=': changeZoom(zoom + 25); break;
      case '-': changeZoom(zoom - 25); break;
      case '0': changeZoom(100); break;
      case 'ArrowLeft': case 'ArrowRight':
        if (!max) return;
        adjust({ x: limit(x + (event.key === 'ArrowLeft' ? -step : step), -max, max) });
        break;
      case 'ArrowUp': case 'ArrowDown':
        if (!max) return;
        adjust({ y: limit(y + (event.key === 'ArrowUp' ? -step : step), -max, max) });
        break;
      default: return;
    }
    event.preventDefault();
  }

  function panTo(event) {
    const start = pan.current;
    if (!start || start.id !== event.pointerId) return;
    const max = (zoom - 100) / 2;
    const dx = (event.clientX - start.cx) * 100 / event.currentTarget.clientWidth;
    const dy = (event.clientY - start.cy) * 100 / event.currentTarget.clientHeight;
    adjust({ x: limit(start.x + dx, -max, max), y: limit(start.y + dy, -max, max) });
  }

  return <article className="study" aria-label={title + ' study'}>
    <div className="pane-header" ref={heading}>
      <h2><span className="tag">{position ? 'B' : 'A'}</span><span>{study?.entry
        ? study.entry.modality + ' · ' + study.entry.name : title + ' study'}</span></h2>
      {study && <div className="actions">
        <button disabled={disabled || busy} onClick={() => input.current.click()}>File…</button>
        <button aria-label={'Clear ' + title.toLowerCase() + ' study'} disabled={disabled || busy}
          onClick={() => { setStudy(null); setError(''); adjust(INITIAL, false); changed(pane, false); }}>
          <Icon name="x" />
        </button>
      </div>}
      {!study && <span className="meta">One file · 32 MiB</span>}
    </div>
    <input type="file" hidden accept={IMAGE_TYPES} ref={input} aria-label={title + ' image'}
      disabled={disabled || busy} onChange={e => { load(Array.from(e.target.files)); e.target.value = ''; }} />
    <div className={'viewer' + (drag ? ' drag' : '')}
      onDrop={e => { e.preventDefault(); setDrag(false); load(Array.from(e.dataTransfer.files)); }}
      onDragOver={e => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}>
      {study ? <>
        <div className={'pan' + (zoom > 100 ? ' zoomed' : '')} tabIndex={0} role="group"
          aria-label={title + ' image controls. Plus and minus zoom, arrow keys pan, zero fits.'}
          onKeyDown={moveWithKeys}
          onPointerDown={e => {
            if (!e.isPrimary || zoom === 100) return;
            pan.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x, y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={panTo} onLostPointerCapture={() => { pan.current = null; }}>
          <canvas id={'frame-' + position} ref={canvas} role="img" aria-label={title + ' ' + study.kind + ' preview'}
            style={{ transform: 'translate(' + x + '%, ' + y + '%) scale(' + zoom / 100 + ')',
              filter: 'brightness(' + brightness + '%) contrast(' + contrast + '%) invert(' + Number(inverted) + ')' }} />
        </div>
        <span className="file-info">{study.entry ? study.entry.source + ' · Public' : study.kind} · {study.width} × {study.height} px</span>
        <div className="zoom">
          <button aria-label="Zoom out" disabled={zoom <= 100} onClick={() => changeZoom(zoom - 25)}>−</button>
          <button title="Fit to window" aria-label="Fit to window" onClick={() => changeZoom(100)}>{zoom}%</button>
          <button aria-label="Zoom in" disabled={zoom >= 500} onClick={() => changeZoom(zoom + 25)}>+</button>
        </div>
      </> : <button className="select" onClick={() => input.current.click()} disabled={disabled || busy}>
        <Icon name="image" size={36} />
        <span className="pick"><Icon name="plus" />{busy ? 'Reading file…' : 'Open ' + title.toLowerCase() + ' image'}</span>
        <span>or drop a file here</span>
      </button>}
    </div>
    {busy && (progress !== null && progress < 100
      ? <div className="notice transfer">
          <label>Downloading scan · {progress}%
            <progress value={progress} max="100" aria-label={'Panel ' + (position ? 'B' : 'A') + ' download'} />
          </label>
          <button type="button" className="small" onClick={() => controller.current?.abort()}>Cancel</button>
        </div>
      : <p className="notice" role="status">Opening study…</p>)}
    {error && <p role="alert" className="notice error">{error}{study && ' Your previous image is still open.'}</p>}
    {study && <div className="settings">
      <h2 className="settings-title"><span className="tag">{position ? 'B' : 'A'}</span>Display controls</h2>
      {study.frames > 1 && <Range label={study.kind === 'NIfTI' ? 'Slice' : 'Frame'}
        value={frame + 1} min={1} max={study.frames} suffix={'/' + study.frames}
        change={n => { if (!disabled) { setFrame(n - 1); syncFrame(n - 1); changed(pane, true); } }} />}
      <Range label="Brightness" value={brightness} change={n => adjust({ brightness: n })} />
      <Range label="Contrast" value={contrast} change={n => adjust({ contrast: n })} />
      <div className="actions">
        <button className="small" aria-pressed={inverted} onClick={() => adjust({ inverted: !inverted })}>Invert</button>
        <button className="small" onClick={() => adjust(INITIAL)}>Reset view</button>
        <span className="meta">{zoom > 100 ? 'Drag to move' : 'Zoom in to pan'}</span>
      </div>
    </div>}
  </article>;
});

function TextInput({ value, change, position }) {
  const [error, setError] = useState('');
  const input = useRef(null);
  const token = useRef(0);
  const title = LABELS[position];
  async function read(file) {
    if (!file) return;
    const request = ++token.current;
    try {
      const text = await openText(file);
      if (request === token.current) { change(text); setError(''); }
    } catch (e) { if (request === token.current) setError(e.message); }
  }
  return <article className="study text-study">
    <div className="pane-header">
      <h2><span className="tag">{position ? 'B' : 'A'}</span>{title} report</h2>
      <button onClick={() => input.current.click()}><Icon name="file" />Open .txt</button>
      <input hidden ref={input} type="file" accept=".txt,text/plain" aria-label={title + ' text file'}
        onChange={e => { read(e.target.files[0]); e.target.value = ''; }} />
    </div>
    <textarea maxLength={TEXT_LIMIT} value={value} aria-label={title + ' report'}
      placeholder={'Paste the ' + title.toLowerCase() + ' report here'} autoComplete="off"
      spellCheck={false} autoCorrect="off" autoCapitalize="off"
      onChange={e => { ++token.current; change(e.target.value); setError(''); }} />
    <div className="pane-bottom">
      <span className="meta">{value.length.toLocaleString('en-US')} / 24,000 characters</span>
      <button disabled={!value} onClick={() => { ++token.current; change(''); setError(''); }}>Clear</button>
    </div>
    {error && <p role="alert" className="notice error">{error}</p>}
  </article>;
}

function Reports() {
  const [texts, setTexts] = useState(['', '']);
  const [changes, setChanges] = useState(null);
  const [swapped, setSwapped] = useState(false);
  const order = swapped ? [1, 0] : [0, 1];
  const ready = texts.every(t => t.trim());
  const compare = () => {
    const a = texts[order[0]].replace(/\r\n?/g, '\n');
    const b = texts[order[1]].replace(/\r\n?/g, '\n');
    setChanges(diffWordsWithSpace(a, b, { timeout: 400, maxEditLength: 2000 }) || false);
  };
  const identical = changes && changes.every(part => !part.added && !part.removed);
  return <>
    <div className="toolbar">
      <p>Paste two reports or open UTF-8 text files. Compare the wording only.</p>
      <button className="outlined" disabled={!texts.some(Boolean)}
        onClick={() => { setSwapped(!swapped); setChanges(null); }}>⇄ Swap reports</button>
    </div>
    <div className="pair">{order.map((index, position) =>
      <TextInput key={index} value={texts[index]} position={position} change={value => {
        setTexts(prev => prev.map((t, i) => i === index ? value : t)); setChanges(null);
      }} />)}
    </div>
    <div className="report-actions">
      <button className="main-action" disabled={!ready} onClick={compare}><Icon name="compare" />Compare wording</button>
      <span className="meta">Text differences cannot establish a medical change.</span>
    </div>
    <div aria-live="polite">
      {changes === false && <p className="notice error">The reports have too many differences to show at once. Compare shorter sections.</p>}
      {identical && <p className="notice">The report text is identical.</p>}
      {changes && !identical && <div className="result">
        <h2>Wording changes</h2>
        <p className="legend"><del>Removed</del><ins>Added</ins></p>
        <div className="diff">{changes.map(({ removed, added, value }, i) => removed
          ? <del key={i}>{value}</del> : added ? <ins key={i}>{value}</ins> : <span key={i}>{value}</span>)}</div>
      </div>}
    </div>
  </>;
}

function Images() {
  const [linked, setLinked] = useState(false);
  const [sideBySide, setSideBySide] = useState(true);
  const [loaded, setLoaded] = useState([false, false]);
  const [control, setControl] = useState([INITIAL, INITIAL]);
  const [swapped, setSwapped] = useState(false);
  const [revision, setRevision] = useState(0);
  const [sending, setSending] = useState(false);
  const [sources, setSources] = useState([null, null]);
  const [pending, setPending] = useState([false, false]);
  const viewers = useRef([]);
  const hasPublic = sources.some(Boolean);
  const pair = new Set(sources.map(entry => entry?.key));
  const isPair = pair.has('mr-prostate-t2') && pair.has('mr-prostate-adc');
  const loading = (pane, busy) => setPending(prev => prev.map((v, i) => i === pane ? busy : v));
  const order = swapped ? [1, 0] : [0, 1];
  const both = loaded.every(Boolean);
  useEffect(() => {
    if (!isPair) return;
    setLinked(true);
    setControl([INITIAL, INITIAL]);
    const active = viewers.current[0];
    viewers.current[1]?.setFrame(active.frame);
  }, [isPair]);
  function changed(pane, exists, source) {
    if (source !== undefined || !exists) {
      setSources(previous => previous.map((v, i) => i === pane ? source : v));
      setLinked(false);
    }
    setRevision(n => n + 1);
    setLoaded(previous => previous.map((v, i) => i === pane ? exists : v));
    if (!exists) setLinked(false);
  }
  return <>
    {catalog.length > 0 && <Library loaded={order.map(pane => loaded[pane])}
      disabled={sending || pending.some(Boolean)}
      open={(position, entry, reveal) => viewers.current[order[position]]?.open(entry, reveal)} />}
    {hasPublic && <p className="public-warning" role="status">{isPair
      ? 'Two views of the same prostate MRI exam. Move a slice control to explore the T2 image and ADC map together.'
      : (sources[0] && sources[0] === sources[1]) ? 'Both panels show the same public scan.'
      : 'Public scans come from different exams. They cannot show how one person’s condition changed.'}</p>}
    <div className="toolbar">
      <p>PNG, JPEG, uncompressed grayscale DICOM or NIfTI (.nii, .nii.gz)</p>
      <div className="actions">
        <label className={'link-views' + (!both ? ' muted' : '')}>
          <input type="checkbox" disabled={!both} checked={linked}
            onChange={e => {
              setLinked(e.target.checked);
              if (e.target.checked) {
                setControl([control[order[0]], control[order[0]]]);
                if (isPair) viewers.current[order[1]].setFrame(viewers.current[order[0]].frame);
              }
            }} />
          Link views
        </label>
        <button className="outlined" disabled={!loaded.some(Boolean) || sending || pending.some(Boolean)}
          onClick={() => { setSwapped(!swapped); setRevision(n => n + 1); }}>⇄ Swap studies</button>
      </div>
    </div>
    {both && <div className="layout-switch" role="group" aria-label="Image layout">
      <button aria-pressed={sideBySide} onClick={() => setSideBySide(true)}>Side by side</button>
      <button aria-pressed={!sideBySide} onClick={() => setSideBySide(false)}>Stacked</button>
    </div>}
    <div className={'pair' + (both && sideBySide ? ' split' : '')}>
      {order.map((pane, position) => <Study key={pane} pane={pane} position={position}
        ref={node => { viewers.current[pane] = node; }} loading={loading}
        syncFrame={frame => { if (linked && isPair) viewers.current[1 - pane]?.setFrame(frame); }}
        disabled={sending} changed={changed} controls={control[pane]} adjust={(patch, link = linked) =>
          setControl(prev => prev.map((value, i) => i === pane || link ? { ...value, ...patch } : value))} />)}
    </div>
    <p className="note"><Icon name="info" size={17} />
      Views use the file’s pixel order. Images are not automatically aligned or matched to physical scale.
      Check orientation and slice selection before comparing.</p>
    {catalog.length > 0 && <Credits />}
    {import.meta.env.DEV && import.meta.env.MODE === 'private' && !hasPublic && !pending.some(Boolean) &&
      <PrivateAnalysis key={revision} ready={loaded.some(Boolean)} sending={sending} setSending={setSending} />}
  </>;
}

function Workspace({ tab }) {
  return <>
    <section hidden={tab !== 'Images'}><Images /></section>
    <section hidden={tab !== 'Reports'}><Reports /></section>
  </>;
}

export default function Reader() {
  const [tab, setTab] = useState('Images');
  const [version, setVersion] = useState(0);
  const [message, setMessage] = useState('');
  return <>
    <header><div className="wrap top">
      <div className="brand"><Icon name="logo" size={28} /><span>MedGamma</span></div>
      <span className="privacy"><Icon name="check" />{import.meta.env.MODE === 'private' ? 'Private setup' : 'On this device'}</span>
      <button className="outlined" onClick={() => { setVersion(n => n + 1); setMessage('Cleared both images and reports.'); }}>
        <Icon name="x" size={14} /> Clear all
      </button>
    </div></header>
    <main className="wrap" onInput={() => setMessage('')} onClick={() => setMessage('')}>
      <h1>Compare your studies</h1>
      <p className="intro">When my dad was ill, I wanted to see his scans side by side and find the words that changed
        between reports. I built this so I could do both in one place.{' '}
        {import.meta.env.MODE === 'private'
        ? 'Files stay in this tab unless you explicitly send a preview for analysis.'
        : 'Your own images and reports stay in this tab.'}</p>
      <nav aria-label="Choose a comparison">
        {['Images', 'Reports'].map(label =>
          <button key={label} aria-pressed={tab === label} onClick={() => { setTab(label); setMessage(''); }}>
            <Icon name={label === 'Images' ? 'image' : 'file'} size={18} />{label}
          </button>)}
      </nav>
      <div role="status" className="feedback">{message}</div>
      <Workspace key={version} tab={tab} />
      <footer><p>For personal review only. This tool cannot diagnose or guide treatment.</p>
        <div className="actions">
          <span>{import.meta.env.MODE === 'private' ? 'MedGemma requires consent' : 'MedGemma inference off'}</span>
          <a data-standalone-nav="" href="https://github.com/manan0308/medgemma-radiology" rel="noreferrer" target="_blank">Source &amp; setup ↗</a>
        </div>
      </footer>
    </main>
  </>;
}
