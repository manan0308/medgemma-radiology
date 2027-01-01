import React, { useEffect, useRef } from 'react';
import { Icon } from './Icon';
import { DEFAULT_DISPLAY, useStore } from '../store/useStore';
import { modalityAbbr } from '../lib/format';
import { drawFrame } from '../reader/files';

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function Picture({ file, frame = file.frame, thumbnail = false, forwarded }) {
  const canvas = useRef();
  const { zoom, x, y, brightness, contrast, inverted } = file.display;
  useEffect(() => {
    const surface = canvas.current;
    drawFrame(surface, file.study, frame);
    if (forwarded) forwarded.current = surface;
  }, [file.study, frame, forwarded]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={file.name + ' slice ' + (frame + 1)}
      className="w-full h-full object-contain"
      style={
        thumbnail
          ? undefined
          : {
              transform: 'translate(' + x + '%, ' + y + '%) scale(' + zoom / 100 + ')',
              filter:
                'brightness(' +
                brightness +
                '%) contrast(' +
                contrast +
                '%) invert(' +
                Number(inverted) +
                ')',
            }
      }
    />
  );
}

function zoomPatch(display, value) {
  const zoom = clamp(value, 100, 500);
  const max = (zoom - 100) / 2;
  return { zoom, x: clamp(display.x, -max, max), y: clamp(display.y, -max, max) };
}

export function Film({ file, canvasRef }) {
  const { adjustDisplay, tweaks } = useStore();
  const { zoom, x, y } = file.display;
  const pan = useRef(null);
  const adjust = (patch) => adjustDisplay(file.id, patch);
  const max = (zoom - 100) / 2;
  const keys = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 15 : 5;
    switch (e.key) {
      case '+':
      case '=':
        adjust(zoomPatch(file.display, zoom + 25));
        break;
      case '-':
        adjust(zoomPatch(file.display, zoom - 25));
        break;
      case '0':
        adjust(zoomPatch(file.display, 100));
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        if (!max) return;
        adjust({ x: clamp(x + (e.key === 'ArrowLeft' ? -step : step), -max, max) });
        break;
      case 'ArrowUp':
      case 'ArrowDown':
        if (!max) return;
        adjust({ y: clamp(y + (e.key === 'ArrowUp' ? -step : step), -max, max) });
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  return (
    <div className="film relative overflow-hidden flex-1">
      <div
        className={'pan absolute inset-0' + (max ? ' zoomed' : '')}
        role="group"
        tabIndex={0}
        aria-label="Image controls. Plus and minus zoom, arrow keys pan, zero fits."
        onKeyDown={keys}
        onPointerDown={(e) => {
          if (!max || !e.isPrimary) return;
          pan.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x, y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const start = pan.current;
          if (!start || start.id !== e.pointerId) return;
          const dx = ((e.clientX - start.cx) * 100) / e.currentTarget.clientWidth;
          const dy = ((e.clientY - start.cy) * 100) / e.currentTarget.clientHeight;
          adjust({ x: clamp(start.x + dx, -max, max), y: clamp(start.y + dy, -max, max) });
        }}
        onLostPointerCapture={() => {
          pan.current = null;
        }}
      >
        <Picture file={file} forwarded={canvasRef} />
      </div>
      <div className="film-meta absolute font-mono">
        {tweaks.view === 'patient'
          ? file.entry
            ? 'Public scan'
            : 'Personal file'
          : file.study.kind + ' · ' + file.study.width + ' × ' + file.study.height}
      </div>
    </div>
  );
}

export function Zoom({ file }) {
  const { adjustDisplay } = useStore();
  const { zoom } = file.display;
  const update = (v) => adjustDisplay(file.id, zoomPatch(file.display, v));
  return (
    <div className="zoom flex items-center">
      <button
        className="btn btn-ghost btn-xs"
        aria-label="Zoom out"
        disabled={zoom <= 100}
        onClick={() => update(zoom - 25)}
      >
        −
      </button>
      <button
        className="btn btn-ghost btn-xs font-mono"
        aria-label="Fit to window"
        onClick={() => update(100)}
      >
        {zoom}%
      </button>
      <button
        className="btn btn-ghost btn-xs"
        aria-label="Zoom in"
        disabled={zoom >= 500}
        onClick={() => update(zoom + 25)}
      >
        +
      </button>
    </div>
  );
}

export function Slice({ file }) {
  const { changeFrame } = useStore();
  const { frames, kind } = file.study;
  return frames > 1 ? (
    <label className="slice hairline-t flex items-center gap-2 px-3">
      <span className="text-xs text-muted">{kind === 'DICOM' ? 'Frame' : 'Slice'}</span>
      <input
        type="range"
        min={1}
        max={frames}
        aria-label={kind === 'DICOM' ? 'Frame' : 'Slice'}
        value={file.frame + 1}
        onChange={(e) => changeFrame(file.id, Number(e.target.value) - 1)}
      />
      <output className="font-mono text-xs">
        {file.frame + 1}/{frames}
      </output>
    </label>
  ) : null;
}

export function Display({ file }) {
  const { adjustDisplay } = useStore();
  const adjust = (patch) => adjustDisplay(file.id, patch);
  return (
    <div className="surface p-3">
      <div className="eyebrow mb-1">Display · {file.name}</div>
      {['brightness', 'contrast'].map((key) => (
        <label key={key} className="flex items-center gap-2 text-xs adjustment">
          <span className="capitalize text-muted">{key}</span>
          <input
            type="range"
            min="20"
            max="220"
            value={file.display[key]}
            aria-label={key === 'brightness' ? 'Brightness' : 'Contrast'}
            onChange={(e) => adjust({ [key]: Number(e.target.value) })}
          />
          <output className="font-mono text-[10px]">{file.display[key]}%</output>
        </label>
      ))}
      <div className="flex gap-2 mt-1">
        <button
          className={'btn btn-sm' + (file.display.inverted ? ' chip-active' : '')}
          aria-pressed={file.display.inverted}
          onClick={() => adjust({ inverted: !file.display.inverted })}
        >
          Invert
        </button>
        <button className="btn btn-sm" onClick={() => adjust(DEFAULT_DISPLAY)}>
          Reset view
        </button>
      </div>
    </div>
  );
}

export default function Viewer() {
  const { selected, setError } = useStore();
  const file = selected();
  const canvas = useRef(null);
  if (!file) {
    return (
      <div
        className="flex-1 surface flex items-center justify-center dot-grid mg-blank"
        style={{ margin: 16, borderRadius: 10 }}
      >
        <div className="text-center max-w-sm p-4">
          <div className="eyebrow mb-3 opacity-70">No scan loaded</div>
          <h2 className="font-display text-4xl mb-2">Compare your studies.</h2>
          <p className="text-sm text-muted">
            Open a scan to explore it. Open two to view them side by side. Choose Reports to compare wording
            without loading an image.
          </p>
        </div>
      </div>
    );
  }
  const downloadPreview = () => {
    canvas.current?.toBlob((blob) => {
      if (!blob) {
        setError('Could not create a PNG.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'MedGamma-slice-' + (file.frame + 1) + '.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  };

  return (
    <div className="mg-single flex-1 flex flex-col min-h-0" style={{ margin: 16 }}>
      <div className="surface overflow-hidden flex flex-col min-h-0 flex-1">
        <div className="mg-viewbar hairline h-10 px-3 flex items-center gap-2 shrink-0">
          <span className="font-mono text-[10px] text-muted truncate">
            {modalityAbbr(file.modality)} · {file.name}
          </span>
          <div className="grow-1" />
          <Zoom file={file} />
          <div style={{ width: 1, height: 16, background: 'var(--line)' }} />
          <button
            className="btn btn-ghost btn-xs"
            title="Save the unadjusted slice as a PNG"
            onClick={downloadPreview}
          >
            <Icon name="download" size={11} />
            Preview PNG
          </button>
        </div>
        <Film file={file} canvasRef={canvas} />
        <Slice file={file} />
      </div>
    </div>
  );
}
