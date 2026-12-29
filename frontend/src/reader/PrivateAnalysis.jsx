import React, { useRef, useState } from 'react';

// This module is tree-shaken from the public build. The origin is intentionally fixed.
const BASE = 'http://127.0.0.1:8001/api';

async function request(path, body, signal) {
  const result = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET', signal, body, redirect: 'error', credentials: 'omit',
    headers: typeof body === 'string' ? { 'Content-Type': 'application/json' } : {},
  });
  if (!result.ok) throw new Error('The private backend rejected the request.');
  return result.json();
}

export default function PrivateAnalysis({ ready, sending, setSending }) {
  const [allowed, setAllowed] = useState(false);
  const [status, setStatus] = useState('');
  const [report, setReport] = useState(null);
  const [modality, setModality] = useState('general');
  const abort = useRef();
  React.useEffect(() => () => abort.current?.abort(), []);
  if (!['localhost', '127.0.0.1'].includes(location.hostname) || !ready) return null;

  async function analyze() {
    if (!allowed || sending) return;
    const canvases = [0, 1].map(i => document.getElementById('frame-' + i)).filter(Boolean);
    const ids = [];
    abort.current = new AbortController();
    const { signal } = abort.current;
    const timeout = setTimeout(() => abort.current.abort(), 310000);
    setSending(true);
    setAllowed(false);
    setReport(null);
    try {
      setStatus('Checking the local backend…');
      const health = await request('/status', undefined, signal);
      if (!health.modal_configured || !health.modal_reachable) {
        setStatus('Model service unavailable. No images were sent.');
        return;
      }
      setStatus('Sending the selected preview to your private setup…');
      const data = new FormData();
      for (const canvas of canvases) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob || blob.size > 32 * 1024 * 1024) throw new Error('Cannot make preview.');
        data.append('files', blob, 'frame.png');
      }
      const files = await request('/upload', data, signal);
      ids.push(...files.files.map(f => f.id));
      if (ids.length !== canvases.length) throw new Error('A preview could not be saved.');
      const pair = ids.length === 2;
      const result = await request(pair ? '/compare' : '/analyze', JSON.stringify(pair
        ? { current_file_id: ids[1], prior_file_id: ids[0], modality }
        : { file_ids: ids, mode: 'both', modality }), signal);
      if (!result.success) throw new Error('No result.');
      setReport(pair ? { comparison: result.comparison } : result.results[0]);
      setStatus('Unverified model output. Review it with a qualified clinician.');
    } catch {
      setStatus('Analysis unavailable. Check your local backend and private model configuration.');
    } finally {
      clearTimeout(timeout);
      const outcomes = await Promise.allSettled(ids.map(id => fetch(BASE + '/images/' + encodeURIComponent(id), {
        method: 'DELETE', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000),
      })));
      if (outcomes.some(r => r.status !== 'fulfilled' || !r.value.ok)) {
        setStatus(s => s + ' Review the backend upload folder for leftover previews.');
      }
      setSending(false);
    }
  }

  return <details className="result">
    <summary>Optional MedGemma analysis</summary>
    <p>Only use de-identified images. This sends the current frame of each open study to your local backend and configured model provider.
      Display filters and report text stay here. GPU charges may apply. Check backend storage after use.</p>
    <label>Prompt <select value={modality} onChange={e => setModality(e.target.value)} disabled={sending}>
      <option value="general">General</option><option value="brain_mri">Brain MRI</option>
      <option value="ct_abdomen">Abdominal CT</option><option value="chest_xray">Chest X-ray</option>
    </select></label>
    <div className="report-actions">
      <label><input type="checkbox" checked={allowed} disabled={sending} onChange={e => setAllowed(e.target.checked)} />
        I authorize sending these previews for this request.</label>
      <button className="main-action" onClick={analyze} disabled={!allowed || sending}>Send for analysis</button>
    </div>
    <p role="status">{status}</p>
    {report && <div className="diff">{[report.comparison, report.technical, report.simple].filter(Boolean).join('\n\n')}</div>}
  </details>;
}
