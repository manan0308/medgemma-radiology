import { create } from 'zustand';
import { openStudy } from '../reader/files';
import { catalog, getVolume } from '../reader/Library';

const DEFAULT_TWEAKS = {
  theme: 'light',
  density: 'comfortable',
  view: 'clinician',
  accent: 'blue',
  typePair: 'serif-sans',
};
export const DEFAULT_DISPLAY = { zoom: 100, x: 0, y: 0, brightness: 100, contrast: 100, inverted: false };
const empty = {
  files: [],
  history: [],
  selectedFileId: null,
  priorFileId: null,
  comparisonMode: false,
  comparisonTarget: 'prior',
  error: null,
  uploading: false,
  uploadProgress: 0,
  linked: false,
  activePane: 'workspace',
  tweaksOpen: false,
  reports: ['', ''],
  reportVersion: 0,
};
const pairedKeys = ['mr-prostate-t2', 'mr-prostate-adc'];
export const paired = pairedKeys.map((k) => catalog.find((e) => e.key === k)).filter(Boolean);
export const sameExam = (a, b) =>
  a?.entry && b?.entry && a.id !== b.id && paired.includes(a.entry) && paired.includes(b.entry);
const WORKING_SET_BYTES = 160 * 1024 * 1024;
const alignPair = (files, a, b) =>
  sameExam(a, b) ? files.map((f) => (f.id === b.id ? { ...f, frame: a.frame } : f)) : files;
const close = (file) => file?.study.image?.close();
let serial = 0;
let job;

// No persistence middleware. Names, notes, snapshots and pixels only exist in this tab.
export const useStore = create((set, get) => ({
  ...empty,
  tweaks: DEFAULT_TWEAKS,
  setTweak: (key, value) => set((s) => ({ tweaks: { ...s.tweaks, [key]: value } })),
  resetTweaks: () => set({ tweaks: DEFAULT_TWEAKS }),
  setTweaksOpen: (tweaksOpen) => set({ tweaksOpen }),
  setActivePane: (activePane) => set({ activePane, comparisonMode: activePane === 'compare' }),
  setComparisonMode: (on) =>
    set((s) => ({
      comparisonMode: on,
      activePane: on ? 'compare' : s.activePane === 'compare' ? 'workspace' : s.activePane,
    })),
  setComparisonTarget: (comparisonTarget) => set({ comparisonTarget }),
  setError: (error) => set({ error }),
  clearError: () => set({ error: null }),
  selected: () => get().files.find((f) => f.id === get().selectedFileId),
  prior: () => get().files.find((f) => f.id === get().priorFileId),
  selectFile: (id, target = 'current') =>
    set((s) => {
      const a = target === 'prior' ? 'priorFileId' : 'selectedFileId';
      const b = target === 'prior' ? 'selectedFileId' : 'priorFileId';
      const other = s[b] === id ? s[a] : s[b];
      const selected = s.files.find((f) => f.id === id);
      const kept = s.files.find((f) => f.id === other);
      return { [a]: id, [b]: other, linked: false, files: alignPair(s.files, kept, selected) };
    }),
  swap: () => set((s) => ({ priorFileId: s.selectedFileId, selectedFileId: s.priorFileId })),
  changeFile: (id, update) =>
    set((s) => ({ files: s.files.map((f) => (f.id === id ? { ...f, ...update } : f)) })),
  adjustDisplay: (id, patch) =>
    set((s) => {
      const sync = s.linked && s.comparisonMode;
      const two = (file) => file.id === s.selectedFileId || file.id === s.priorFileId;
      return {
        files: s.files.map((f) =>
          f.id === id || (sync && two(f)) ? { ...f, display: { ...f.display, ...patch } } : f,
        ),
      };
    }),
  linkViews: (linked) => {
    set({ linked });
    const first = get().prior();
    if (linked && first) get().adjustDisplay(first.id, first.display);
  },
  changeFrame: (id, n) =>
    set((s) => {
      const selected = s.selected(),
        prior = s.prior();
      const sync = sameExam(selected, prior);
      return {
        files: s.files.map((f) =>
          f.id === id || (sync && (selected === f || prior === f))
            ? { ...f, frame: Math.max(0, Math.min(f.study.frames - 1, n)) }
            : f,
        ),
      };
    }),
  cancel: () => {
    job?.abort();
    job = undefined;
    set({ uploading: false, uploadProgress: 0 });
  },
  // Keep a bounded working set. A personal file is never passed to getVolume or fetch.
  openFiles: async (sources, action = 'open') => {
    if (!sources.length || get().uploading) return;
    const controller = new AbortController();
    job = controller;
    const added = [],
      staged = [];
    set({ uploading: true, uploadProgress: 0, error: null });
    try {
      let decoded = get().files.reduce((n, f) => n + f.study.bytes, 0);
      const missing = sources.filter(
        (source) => !catalog.includes(source) || !get().files.some((f) => f.entry === source),
      );
      if (get().files.length + missing.length > 12)
        throw new Error('Keep up to 12 studies open. Close a series before opening more.');
      for (const [i, source] of sources.entries()) {
        const entry = catalog.includes(source) ? source : null;
        const loaded = entry && get().files.find((f) => f.entry === entry);
        if (loaded) {
          staged.push(loaded);
          continue;
        }
        const progress = (per) => {
          if (job === controller)
            set({ uploadProgress: Math.round(((i + per / 100) * 100) / sources.length) });
        };
        const file = entry ? await getVolume(entry, controller.signal, progress) : source;
        if (controller.signal.aborted) return;
        const study = await openStudy(file);
        if (controller.signal.aborted) {
          study.image?.close();
          return;
        }
        decoded += study.bytes;
        if (decoded > WORKING_SET_BYTES) {
          study.image?.close();
          throw new Error('These scans exceed 160 MiB when opened. Close a series or choose smaller files.');
        }
        if (entry) study.limits = [0, 255];
        const record = {
          id: 'series-' + ++serial,
          entry,
          study,
          timestamp: Date.now(),
          name: entry ? entry.name : file.name,
          size: file.size,
          display: DEFAULT_DISPLAY,
          frame: Math.floor(study.frames / 2),
          modality: entry?.modality === 'MRI' ? 'mri' : entry ? 'ct' : 'general',
          report: '',
          notes: '',
          context: {},
        };
        added.push(record);
        staged.push(record);
        progress(100);
      }
      if (job !== controller) return;
      const s = get();
      const files = [...s.files, ...added];
      let current = staged.at(-1),
        previous = staged.at(-2);
      if (action === 'compare' && s.comparisonMode && staged.length === 1) {
        const other = s.comparisonTarget === 'prior' ? s.selected() : s.prior();
        const target = s.comparisonTarget === 'prior' ? s.prior() : s.selected();
        // Opening a personal study should never silently compare it with a public study.
        if (other && (current.entry || !other.entry)) {
          previous = other.id === current.id ? target : other;
          if (s.comparisonTarget === 'prior') [current, previous] = [previous, current];
        }
      }
      const fallback = [s.selected(), s.prior(), ...files].filter((f) => f && f.id !== current.id);
      previous ??= fallback.find((f) => !!f.entry === !!current.entry) || fallback[0];
      const comparing = Boolean(
        previous &&
        (staged.length === 2 ||
          (action === 'compare' && (current.entry || !previous.entry)) ||
          (!current.entry && !previous.entry)),
      );
      const ids = staged.map((f) => f.id).reverse();
      set({
        files: alignPair(files, previous, current),
        history: [...ids, ...s.history.filter((id) => !ids.includes(id))],
        priorFileId: previous?.id || null,
        selectedFileId: current.id,
        activePane: comparing ? 'compare' : 'workspace',
        comparisonMode: comparing,
        comparisonTarget: 'prior',
        linked: false,
      });
    } catch (e) {
      if (job === controller && !controller.signal.aborted)
        set({ error: e.message || 'This study could not be opened.' });
    } finally {
      for (const f of added) if (!get().files.some((item) => item.id === f.id)) close(f);
      if (job === controller) {
        job = undefined;
        set({ uploading: false, uploadProgress: 0 });
      }
    }
  },
  removeFile: (id) =>
    set((s) => {
      close(s.files.find((f) => f.id === id));
      const files = s.files.filter((f) => f.id !== id);
      const current = id === s.selectedFileId ? files.at(-1)?.id : s.selectedFileId;
      const prior =
        s.priorFileId !== id && s.priorFileId !== current
          ? s.priorFileId
          : files.find((f) => f.id !== current)?.id;
      return {
        files: alignPair(
          files,
          files.find((f) => f.id === current),
          files.find((f) => f.id === prior),
        ),
        selectedFileId: current || null,
        priorFileId: prior || null,
        history: s.history.filter((entry) => entry !== id),
        linked: false,
        ...(files.length < 2 && (s.comparisonMode || !files.length)
          ? { comparisonMode: false, activePane: 'workspace' }
          : {}),
      };
    }),
  clearSession: () => {
    get().cancel();
    get().files.forEach(close);
    set({ ...empty, reportVersion: get().reportVersion + 1 });
  },
  clearHistory: () => set({ history: [] }),
  editReport: (index, value) =>
    set((s) => ({ reports: s.reports.map((text, i) => (i === index ? value : text)) })),
  setReports: (reports) => {
    const old = get().reports;
    if (
      old.some((s, i) => s && s !== reports[i]) &&
      !window.confirm('Replace the text in Reports with the two attached reports?')
    )
      return;
    set({ reports, reportVersion: get().reportVersion + 1, comparisonMode: false, activePane: 'reports' });
  },
}));
export default useStore;
