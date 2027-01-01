import React, { useState, useRef } from 'react';
import { diffWordsWithSpace } from 'diff';
import Icon from './Icon';
import { useStore } from '../store/useStore';
import { openText, TEXT_LIMIT } from '../reader/files';
const LABELS = ['Earlier', 'Later'];

function TextInput({ value, change, position }) {
  const [error, setError] = useState('');
  const input = useRef(null);
  const token = useRef(0);
  React.useEffect(
    () => () => {
      ++token.current;
    },
    [],
  );
  const title = LABELS[position];
  async function read(file) {
    if (!file) return;
    const request = ++token.current;
    try {
      const text = await openText(file);
      if (request === token.current) {
        change(text);
        setError('');
      }
    } catch (e) {
      if (request === token.current) setError(e.message);
    }
  }
  return (
    <article className="study text-study surface p-4">
      <div className="pane-header flex items-center justify-between gap-2 mb-3">
        <h2>
          <span className="tag">{position ? 'B' : 'A'}</span>
          {title} report
        </h2>
        <button className="btn btn-sm" onClick={() => input.current.click()}>
          <Icon name="file" />
          Open .txt
        </button>
        <input
          hidden
          ref={input}
          type="file"
          accept=".txt,text/plain"
          aria-label={title + ' text file'}
          onChange={(e) => {
            read(e.target.files[0]);
            e.target.value = '';
          }}
        />
      </div>
      <textarea
        className="input"
        rows="10"
        maxLength={TEXT_LIMIT}
        value={value}
        aria-label={title + ' report'}
        placeholder={'Paste the ' + title.toLowerCase() + ' report here'}
        autoComplete="off"
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        onChange={(e) => {
          ++token.current;
          change(e.target.value);
          setError('');
        }}
      />
      <div className="pane-bottom flex items-center justify-between text-xs text-muted mt-2">
        <span className="meta">{value.length.toLocaleString('en-US')} / 24,000 characters</span>
        <button
          className="btn btn-sm"
          disabled={!value}
          onClick={() => {
            ++token.current;
            change('');
            setError('');
          }}
        >
          Clear
        </button>
      </div>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
    </article>
  );
}

export default function Reports() {
  const { reports: texts, editReport } = useStore();
  const [changes, setChanges] = useState(null);
  const [swapped, setSwapped] = useState(false);
  const order = swapped ? [1, 0] : [0, 1];
  const ready = texts.every((t) => t.trim());
  const compare = () => {
    const a = texts[order[0]].replace(/\r\n?/g, '\n');
    const b = texts[order[1]].replace(/\r\n?/g, '\n');
    setChanges(diffWordsWithSpace(a, b, { timeout: 400, maxEditLength: 2000 }) || false);
  };
  const identical = changes && changes.every((part) => !part.added && !part.removed);
  return (
    <div className="mg-reports overflow-y-auto flex-1 min-h-0 p-4">
      <div className="toolbar surface flex items-center justify-between gap-3 p-4 mb-4">
        <p>Paste two reports or open UTF-8 text files. Compare the wording only.</p>
        <button
          className="btn btn-sm"
          disabled={!texts.some(Boolean)}
          onClick={() => {
            setSwapped(!swapped);
            setChanges(null);
          }}
        >
          Swap reports
        </button>
      </div>
      <div className="report-pair grid gap-4">
        {order.map((index, position) => (
          <TextInput
            key={index}
            value={texts[index]}
            position={position}
            change={(value) => {
              editReport(index, value);
              setChanges(null);
            }}
          />
        ))}
      </div>
      <div className="report-actions">
        <button className="btn btn-sm btn-primary" disabled={!ready} onClick={compare}>
          <Icon name="compare" />
          Compare wording
        </button>
        <span className="meta">Text differences cannot establish a medical change.</span>
      </div>
      <div aria-live="polite">
        {changes === false && (
          <p className="notice error">
            The reports have too many differences to show at once. Compare shorter sections.
          </p>
        )}
        {identical && <p className="notice">The report text is identical.</p>}
        {changes && !identical && (
          <div className="result surface p-4">
            <h2>Wording changes</h2>
            <p className="legend">
              <del>Removed</del>
              <ins>Added</ins>
            </p>
            <div className="diff">
              {changes.map(({ removed, added, value }, i) =>
                removed ? (
                  <del key={i}>{value}</del>
                ) : added ? (
                  <ins key={i}>{value}</ins>
                ) : (
                  <span key={i}>{value}</span>
                ),
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
