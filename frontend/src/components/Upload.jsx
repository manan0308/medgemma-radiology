import React, { useRef } from 'react';
import { Icon } from './Icon';
import { useStore } from '../store/useStore';
import { IMAGE_TYPES } from '../reader/files';

export default function Upload() {
  const { openFiles, uploading, comparisonMode } = useStore();
  const inputRef = useRef(null);
  const handle = (files) => openFiles(Array.from(files), comparisonMode ? 'compare' : 'open');
  return (
    <div
      className="surface p-4 upload"
      onDragOver={(e) => {
        e.preventDefault();
        e.currentTarget.classList.add('drop');
      }}
      onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
      onDrop={(e) => {
        e.preventDefault();
        e.currentTarget.classList.remove('drop');
        handle(e.dataTransfer.files);
      }}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="eyebrow">Local files</div>
        <div className="text-[10px] font-mono text-faint">32 MiB per file</div>
      </div>
      <button
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className="w-full flex flex-col items-center justify-center gap-2 py-5 rounded-md dot-grid"
        style={{ border: '1px dashed var(--line-strong)' }}
      >
        <div
          className="w-9 h-9 rounded-md flex items-center justify-center text-accent"
          style={{ background: 'var(--accent-soft)' }}
        >
          <Icon name="upload" size={16} />
        </div>
        <div className="text-sm">
          <span className="text-ink font-medium">Drop scans</span>
          <span className="text-muted"> or click to browse</span>
        </div>
        <div className="text-[11px] font-mono text-faint">PNG · JPG · DICOM · NIfTI</div>
      </button>
      <input
        ref={inputRef}
        hidden
        type="file"
        aria-label="Open scans"
        multiple
        accept={IMAGE_TYPES}
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
