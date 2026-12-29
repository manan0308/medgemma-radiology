import React, { useRef } from 'react';
import Icon from '../components/Icon';

export const catalog = __STUDIES__;

export async function getVolume(entry, signal, onProgress) {
  // Build the volume request only from the trusted catalog.
  if (!catalog.includes(entry)) throw new Error('Study unavailable.');
  const response = await fetch('./library/' + entry.key + '.nii.gz', {
    mode: 'same-origin', credentials: 'omit', redirect: 'error', signal, referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error('Could not download the public study. Please try again.');
  let content;
  if (response.body && onProgress) {
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    let previous = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > 64 * 1024 * 1024) {
          await reader.cancel();
          throw new Error('This study exceeds the size limit.');
        }
        chunks.push(value);
        const percent = Math.min(99, Math.floor(received / entry.bytes * 100));
        if (percent !== previous) {
          onProgress(percent);
          previous = percent;
        }
      }
    } finally { reader.releaseLock(); }
    content = new Blob(chunks);
    onProgress(100);
  } else {
    content = await response.blob();
  }
  // Some static hosts add a gzip Content-Encoding header to an already gzipped file.
  const signature = new Uint8Array(await content.slice(0, 2).arrayBuffer());
  const compressed = signature[0] === 0x1f && signature[1] === 0x8b;
  return new File([content], entry.key + (compressed ? '.nii.gz' : '.nii'));
}

export function Library({ open, disabled, loaded }) {
  const dialog = useRef(null);
  const [browsing, setBrowsing] = React.useState(false);
  const byKey = key => catalog.find(entry => entry.key === key);
  const t2 = byKey('mr-prostate-t2');
  const adc = byKey('mr-prostate-adc');
  const choose = (position, entry) => {
    dialog.current.close();
    open(position, entry);
  };
  return <>
    <div className="library-strip">
      <div>
        <h2>Public scan library</h2>
        <p>I’ve included three CT and five MRI volumes so you can explore the viewer without opening a personal file.</p>
      </div>
      <div className="actions">
        <button className="outlined" disabled={disabled} onClick={() => { setBrowsing(true); dialog.current.showModal(); }}>
          <Icon name="layers" />Browse scans
        </button>
        {!loaded.some(Boolean) && <button className="outlined" disabled={disabled}
          onClick={() => open(0, byKey('ct-spleen'))}>Open CT</button>}
        {!loaded.some(Boolean) && <button className="main-action" disabled={disabled}
          onClick={() => { open(0, t2); open(1, adc, false); }}>Open paired MRI</button>}
      </div>
    </div>
    <dialog onClose={() => setBrowsing(false)} ref={dialog} aria-labelledby="library-title" className="library-dialog">
      <div className="dialog-title">
        <h2 id="library-title">Choose a public scan</h2>
        <button aria-label="Close scan library" onClick={() => dialog.current.close()}><Icon name="x" size={22} /></button>
      </div>
      <p>Choose A or B to open the scan in that panel. The prostate MRI shows a T2 image and an ADC map from one exam.
        The other scans are from different people.</p>
      <div className="catalog">
        {browsing && catalog.map(entry => <article className="volume" key={entry.key}>
          <img src={'./library/' + entry.key + '.png'} alt="" width="148" height="114" />
          <div className="card-body">
            <strong>{entry.modality} · {entry.name}</strong>
            <small>{entry.source} · {entry.slices} slices · {(entry.bytes / 1e6).toFixed(1)} MB</small>
            <div className="actions">
              {['A', 'B'].map((slot, position) => <button className="small" key={slot}
                disabled={disabled} aria-label={entry.modality + ' ' + entry.name + ' in panel ' + slot}
                onClick={() => choose(position, entry)}>{loaded[position] ? 'Replace ' : 'Open '}{slot}</button>)}
            </div>
          </div>
        </article>)}
      </div>
      <Credits />
    </dialog>
  </>;
}

export function Credits() {
  return <p className="credits">
    De-identified scans adapted for display from <a target="_blank" rel="noreferrer"
      href="https://doi.org/10.5281/zenodo.7262581">AMOS</a> by Ji et al. (<a target="_blank" rel="noreferrer"
      href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) and the <a target="_blank" rel="noreferrer"
      href="https://registry.opendata.aws/msd/">Medical Segmentation Decathlon</a> by Simpson et al. (<a target="_blank"
      rel="noreferrer" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>).
    {' '}<a target="_blank" rel="noreferrer" href="./library/LICENSE.txt">Sources and changes ↗</a>
  </p>;
}
