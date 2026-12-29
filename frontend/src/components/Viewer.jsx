import React, { useState } from 'react';
import { Icon } from './Icon';
import { useStore } from '../store/useStore';
import { modalityAbbr } from '../lib/format';

function Placeholder({ file }) {
  return (
    <div className="stripes-placeholder w-full h-full flex items-center justify-center relative">
      <div className="text-center">
        <div className="eyebrow mb-1 opacity-70">Placeholder</div>
        <div className="font-display text-3xl text-muted">{file.placeholderLabel || 'scan'}</div>
        <div className="font-mono text-[10px] text-faint mt-2">Drop real image to preview</div>
      </div>
    </div>
  );
}

export default function Viewer() {
  const { selected, showHeatmap, setShowHeatmap, results, tweaks, setError } = useStore();
  const file = selected();
  const result = file ? results[file.id] : null;
  const [zoom, setZoom] = useState(1);
  const patientCopy = {
    brain_mri:
      'This is a derived axial brain MRI view. The colored area marks the tumor region used in the longitudinal demo so you can compare how it changes over time.',
    chest_xray:
      "This is a chest X-ray taken from the front. The bright areas are bone (ribs, spine), and the dark areas are air inside your lungs.",
    general:
      'This panel shows the preview. The optional edge map highlights contrast changes.',
  };

  if (!file) {
    return (
      <div className="flex-1 surface flex items-center justify-center dot-grid" style={{ margin: 16, borderRadius: 10 }}>
        <div className="text-center max-w-sm">
          <div className="eyebrow mb-3">No scan loaded</div>
          <h2 className="font-display text-4xl mb-2">A calmer second opinion.</h2>
          <p className="text-sm text-muted">
            Launch the MRI walkthrough from the left for a zero-setup demo, or drop a CT, MRI, or
            X-ray into the upload panel. First live runs can take up to 60-90 seconds while the
            GPU wakes.
          </p>
        </div>
      </div>
    );
  }

  const downloadPreview = async () => {
    if (!file.preview) return;

    try {
      const response = await fetch(file.preview);
      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      const baseName = file.name.replace(/\.[^.]+$/, '');

      link.href = downloadUrl;
      link.download = `${baseName || 'medgamma-preview'}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch {
      setError('Could not download the preview image.');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0" style={{ margin: 16 }}>
      {/* Viewer chrome */}
      <div className="surface overflow-hidden flex flex-col min-h-0 flex-1">
        {/* toolbar */}
        <div className="hairline h-10 px-3 flex items-center gap-2 shrink-0">
          <span className="font-mono text-[10px] text-faint">
            {modalityAbbr(file.sampleModality || 'general')} · {file.name}
          </span>
          <div className="grow-1" />
          <div className="flex items-center gap-1">
            <button className="btn btn-ghost btn-xs" onClick={() => setZoom((z) => Math.max(0.5, z - 0.1))}>−</button>
            <span className="font-mono text-[10px] text-muted w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button className="btn btn-ghost btn-xs" onClick={() => setZoom((z) => Math.min(3, z + 0.1))}>+</button>
          </div>
          <div style={{ width: 1, height: 16, background: 'var(--line)' }} />
          {result?.heatmap && (
            <button
              onClick={() => setShowHeatmap(!showHeatmap)}
              className={`btn btn-xs ${showHeatmap ? 'chip-active' : ''}`}
              style={showHeatmap ? { background: 'var(--accent-soft)', color: 'var(--accent-ink)', borderColor: 'transparent' } : {}}
            >
              <Icon name="spark" size={11} />
              Heatmap
            </button>
          )}
          <button className="btn btn-ghost btn-xs" onClick={downloadPreview} disabled={!file.preview}>
            <Icon name="download" size={11} />
            Preview PNG
          </button>
        </div>

        {/* image */}
        <div className="flex-1 film relative overflow-hidden">
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ transform: `scale(${zoom})`, transition: 'transform .2s ease' }}
          >
            <div className="relative" style={{ width: '70%', aspectRatio: '4/3', maxWidth: '80%' }}>
              {file.preview ? (
                <img
                  src={result?.heatmap && showHeatmap ? 'data:image/png;base64,' + result.heatmap : file.preview}
                  alt={result?.heatmap && showHeatmap ? 'Image edge map' : file.name}
                  className="w-full h-full object-contain rounded-sm"
                />
              ) : (
                <Placeholder file={file} />
              )}
            </div>
          </div>

          {/* Tweak view overlay — patient mode gets an "what you're looking at" caption */}
          {tweaks.view === 'patient' && (
            <div
              className="absolute left-4 right-4 bottom-12 p-3 rounded-md"
              style={{ background: 'rgba(0,0,0,0.55)', color: 'white', backdropFilter: 'blur(6px)' }}
            >
              <div className="eyebrow mb-1" style={{ color: 'oklch(0.85 0.06 85)' }}>What you're looking at</div>
              <p className="text-xs leading-relaxed">
                {file.demoPair ? patientCopy.brain_mri : patientCopy.general}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
