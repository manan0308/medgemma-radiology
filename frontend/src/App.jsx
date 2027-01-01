import React from 'react';
import { useStore, paired } from './store/useStore';
import { Icon } from './components/Icon';
import { useTweaksEffect } from './hooks/useTweaks';
import TopBar from './components/TopBar';
import Upload from './components/Upload';
import ModalityPicker from './components/ModalityPicker';
import ContextPanel from './components/ContextPanel';
import GalleryStrip from './components/GalleryStrip';
import Viewer, { Display } from './components/Viewer';
import AnalysisDrawer from './components/AnalysisDrawer';
import History from './components/History';
import ComparisonView from './components/ComparisonView';
import PDFPreview from './components/PDFPreview';
import TweaksPanel from './components/TweaksPanel';
import Reports from './components/Reports';
import { catalog, Credits } from './reader/Library';
import './index.css';
import './responsive.css';

function Sidebar({ close }) {
  const {
    selected,
    prior,
    comparisonTarget,
    comparisonMode,
    setComparisonMode,
    files,
    uploading,
    openFiles,
    clearSession,
    activePane,
  } = useStore();
  const file = comparisonMode && comparisonTarget === 'prior' ? prior() : selected();
  const browse = React.useRef();
  const open = async (sources, action) => {
    browse.current?.close();
    close();
    await openFiles(sources, action);
  };
  const choose = (entry) => open([entry], comparisonMode ? 'compare' : 'open');
  return (
    <aside className="mg-sidebar shrink-0 flex flex-col gap-3 p-3 overflow-y-auto">
      <Upload />
      {!!catalog.length && (
        <>
          <div className="surface p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="eyebrow">Public scans</div>
              <span className="font-mono text-[10px] text-faint">{catalog.length} studies</span>
            </div>
            <div className="grid gap-1">
              {paired.length === 2 && (
                <button
                  className="btn btn-sm btn-ghost justify-between"
                  disabled={uploading}
                  onClick={() => open(paired, 'compare')}
                >
                  <span>Open paired MRI</span>
                  <span className="font-mono text-[10px] text-faint">T2 + ADC</span>
                </button>
              )}
              {catalog.some((e) => e.key === 'ct-spleen') && (
                <button
                  className="btn btn-sm btn-ghost justify-between"
                  disabled={uploading}
                  onClick={() => open([catalog.find((e) => e.key === 'ct-spleen')], 'open')}
                >
                  <span>Open CT</span>
                  <span className="font-mono text-[10px] text-faint">Abdomen</span>
                </button>
              )}
              <button
                className="btn btn-sm justify-between w-full"
                disabled={uploading}
                onClick={() => browse.current.showModal()}
              >
                <span>Browse scans</span>
                <Icon name="layers" size={13} />
              </button>
            </div>
          </div>
          <dialog className="mg-library surface" ref={browse} aria-label="Public scans">
            <div className="flex justify-between items-center p-4 hairline stick">
              <h2 className="font-display text-2xl">Public scans</h2>
              <button
                className="btn btn-sm"
                aria-label="Close scan library"
                onClick={() => browse.current.close()}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
            <div className="p-4 space-y-4 text-sm">
              <p>
                {comparisonMode
                  ? 'Choose a study to open in ' + (comparisonTarget === 'prior' ? 'A' : 'B') + '. '
                  : 'Choose a study to open in Workspace. '}
                T2 and ADC are two views of one MRI exam. The other studies come from different people.
              </p>
              <div className="volumes grid gap-3">
                {catalog.map((entry) => (
                  <button
                    key={entry.key}
                    className="surface text-left overflow-hidden"
                    onClick={() => choose(entry)}
                  >
                    <img
                      className="film object-contain w-full h-32"
                      loading="lazy"
                      src={'./library/' + entry.key + '.png'}
                      alt=""
                    />
                    <div className="p-3">
                      <strong>
                        {entry.modality} · {entry.name}
                      </strong>
                      <div className="text-xs text-muted mt-1">
                        {entry.source} · {entry.slices} slices · {(entry.bytes / 1e6).toFixed(1)} MB
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              <Credits />
            </div>
          </dialog>
        </>
      )}
      {file && <Display file={file} />}
      {file && !file.entry && <ModalityPicker file={file} />}
      {file && !file.entry && <ContextPanel key={file.id} file={file} />}
      <div className="surface p-3 space-y-2">
        <div className="eyebrow">Options</div>
        <button
          className="text-left w-full flex items-center gap-3"
          role="switch"
          aria-label="Comparison mode"
          aria-checked={comparisonMode}
          disabled={files.length < 2}
          onClick={() => {
            setComparisonMode(!comparisonMode);
            close();
          }}
        >
          <span className="flex-1 min-w-0">
            <span className="block text-[12px] text-ink">Comparison mode</span>
            <span className="block text-[10px] font-mono text-faint">
              {files.length < 2 ? 'Open two studies to compare' : 'Show two studies together'}
            </span>
          </span>
          <span
            className="shrink-0 relative rounded-full"
            style={{
              width: 28,
              height: 16,
              background: comparisonMode ? 'var(--accent)' : 'var(--line-strong)',
            }}
          >
            <span
              className="absolute top-0.5 rounded-full bg-white"
              style={{ width: 12, height: 12, left: comparisonMode ? 14 : 2 }}
            />
          </span>
        </button>
      </div>
      {(!!files.length || activePane === 'reports') && (
        <button
          className="btn btn-sm btn-ghost"
          onClick={() => {
            clearSession();
            close();
          }}
        >
          <Icon name="x" size={12} />
          Clear session
        </button>
      )}
      <div className="grow-1" />
      <div className="text-[11px] text-muted leading-relaxed px-1">
        Personal files stay in this tab. This viewer cannot diagnose conditions.
        {!!catalog.length && (
          <>
            {' '}
            <a
              className="scan-credits underline"
              href="./library/LICENSE.txt"
              target="_blank"
              rel="noreferrer"
            >
              Scan credits
            </a>
          </>
        )}
      </div>
    </aside>
  );
}

function ErrorBar() {
  const { error, clearError, uploading, uploadProgress, cancel } = useStore();
  if (uploading)
    return (
      <div role="status" className="transfer hairline flex gap-3 px-4 items-center text-xs">
        Opening scans… <progress className="flex-1 min-w-0" max={100} value={uploadProgress} />
        <button className="btn btn-sm" onClick={cancel}>
          Cancel
        </button>
      </div>
    );
  if (!error) return null;
  return (
    <div role="alert" className="px-4 py-2 flex items-center gap-2 text-[12px] text-danger hairline">
      <Icon name="alert" size={13} />
      <span>{error}</span>
      <div className="grow-1" />
      <button className="btn btn-ghost btn-xs" onClick={clearError}>
        Dismiss
      </button>
    </div>
  );
}

export default function App() {
  useTweaksEffect();
  const {
    activePane,
    tweaksOpen,
    setTweaksOpen,
    files,
    selectedFileId,
    reportVersion,
    openFiles,
    uploading,
  } = useStore();
  const [expanded, setExpanded] = React.useState(false);
  const autoloadedRef = React.useRef(false);
  React.useEffect(() => {
    if (autoloadedRef.current || files.length || paired.length !== 2 || navigator.connection?.saveData)
      return;
    autoloadedRef.current = true;
    openFiles(paired, 'compare');
  }, [openFiles, files.length]);
  React.useEffect(() => setExpanded(false), [activePane, selectedFileId, files.length]);
  React.useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        if (tweaksOpen) setTweaksOpen(false);
        else if (!document.querySelector('dialog[open]')) setExpanded(false);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [tweaksOpen, setTweaksOpen]);

  return (
    <div className="medgamma h-full flex flex-col" style={{ background: 'var(--paper)' }}>
      <TopBar />
      <ErrorBar />
      <div className={'mg-outer flex-1 flex min-h-0' + (expanded ? ' expanded' : '')}>
        <button
          className="mg-show-controls btn"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Icon name={expanded ? 'x' : 'layers'} size={14} />
          {expanded ? 'Close controls' : 'Open scans & controls'}
          <span className="grow-1" />
          <span className="eyebrow">Local only</span>
        </button>
        <Sidebar close={() => setExpanded(false)} />
        <main className="flex-1 flex flex-col min-h-0 min-w-0">
          {activePane === 'workspace' && (
            <>
              <div className="workspace flex-1 flex min-h-0">
                {!files.length && uploading ? (
                  <div className="flex-1 dot-grid m-4 surface flex items-center justify-center">
                    <span className="spin" />
                  </div>
                ) : (
                  <Viewer />
                )}
                <AnalysisDrawer key={selectedFileId} />
              </div>
              <GalleryStrip />
            </>
          )}
          {activePane === 'compare' && (
            <>
              <ComparisonView />
              <GalleryStrip />
            </>
          )}
          <div hidden={activePane !== 'reports'} className="reports-wrap flex-1 min-h-0 overflow-y-auto">
            <Reports key={reportVersion} />
          </div>
          {activePane === 'history' && <History />}
          {activePane === 'export' && <PDFPreview key={selectedFileId} />}
        </main>
      </div>
      <TweaksPanel />
    </div>
  );
}
