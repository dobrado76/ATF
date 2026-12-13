import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeftRight, Atom, BookOpen, BookPlus, BookText, Boxes, Brain, Clock, CloudUpload, Cpu, ExternalLink, Eye, Files, FileText, Plus,
  Flag, FolderTree, Heart, Images, Key, Landmark, Layers, Library, Pencil, Pyramid, RefreshCw, Scale, ScrollText, Sparkles, Table2, TriangleAlert, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { LocalFilePreviewDto, SoeAssetDto, SoeSectionDto, SoeSummaryDto, SoeSyncResultDto } from '../../../shared/contracts';
import { PageTitle } from '../../components/PageTitle';
import { SortableTh } from '../../components/SortableTh';
import { HtmlPreviewFrame } from '../../components/HtmlPreviewFrame';
import { PdfPreviewFrame } from '../../components/PdfPreviewFrame';
import { flashStatus } from '../../state/statusBar';
import { applyReaderAccess, recordPlace, SoePreview } from './SoePreview';

type Panel = 'records' | 'preview' | 'assets' | 'sync';
type SortKey = 'title' | 'id' | 'detail';

const PAGE_SIZES = [10, 25, 50, 100] as const;
const ROLE_LABELS = ['protagonist', 'antagonist', 'supporting', 'historical'];
const SOE_VIEW_KEY = 'mmg.soe.view';
const ACCESS_FILE = 'access';
const ACCESS_KEY = 'mmg.soe.access';
const VIEW_CHOICES: Array<{ id: Panel; label: string; icon: LucideIcon }> = [
  { id: 'records', label: 'Table', icon: Table2 },
  { id: 'preview', label: 'Preview', icon: Eye },
  { id: 'assets', label: 'Assets', icon: Images },
  { id: 'sync', label: 'Sync', icon: ArrowLeftRight },
];

function loadSoeView(): 'records' | 'preview' {
  try {
    return localStorage.getItem(SOE_VIEW_KEY) === 'preview' ? 'preview' : 'records';
  } catch {
    return 'records';
  }
}

function storeSoeView(view: 'records' | 'preview') {
  try {
    localStorage.setItem(SOE_VIEW_KEY, view);
  } catch {
    // The choice still applies for this session when storage is unavailable.
  }
}

function loadAccessChoice(soeId: string): string {
  try {
    return localStorage.getItem(`${ACCESS_KEY}.${soeId}`) || 'show-all';
  } catch {
    return 'show-all';
  }
}

function storeAccessChoice(soeId: string, value: string) {
  try {
    localStorage.setItem(`${ACCESS_KEY}.${soeId}`, value);
  } catch {
    // The choice still applies until the page is closed.
  }
}

export function SoePage() {
  const { soeId } = useParams();
  const navigate = useNavigate();
  const [soes, setSoes] = useState<SoeSummaryDto[]>([]);
  const [loadError, setLoadError] = useState('');
  const [panel, setPanel] = useState<Panel>(loadSoeView);
  const [file, setFile] = useState('');
  const [section, setSection] = useState<Extract<SoeSectionDto, { ok: true }> | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [occurrence, setOccurrence] = useState(0);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null);
  const [assets, setAssets] = useState<SoeAssetDto[]>([]);
  const [publicPath, setPublicPath] = useState('/images/');
  const [preview, setPreview] = useState<LocalFilePreviewDto | null>(null);
  const [htmlMode, setHtmlMode] = useState<'preview' | 'source'>('preview');
  const [report, setReport] = useState<SoeSyncResultDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('title');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(25);
  const [sectionError, setSectionError] = useState('');
  const [previewFocus, setPreviewFocus] = useState('');
  const [bookMax, setBookMax] = useState<number | null | undefined>(undefined);
  const [accessChoice, setAccessChoice] = useState('show-all');
  const [form, setForm] = useState({
    title: '',
    bucket: '',
    namespace: '',
    siteOrigin: '',
    endpoint: '',
    files: 'characters.en.json, factions.en.json, glossary.en.json, timeline.en.json',
  });

  const selectedSoe = soes.find((item) => item.id === soeId) ?? null;

  async function reloadList(preferId?: string) {
    const result = await window.mmg.soe.list();
    setSoes(result.soes);
    setLoadError(result.ok ? '' : result.message);
    const next = preferId && result.soes.some((item) => item.id === preferId) ? preferId : result.soes[0]?.id;
    if (next && next !== soeId) navigate(`/soe/${next}`, { replace: !soeId });
  }

  useEffect(() => {
    void reloadList(soeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedSoe) return;
    if (file === ACCESS_FILE) {
      if (bookMax === undefined) return;
      if (bookMax !== null) return;
      const nextFile = selectedSoe.datasetFiles[0] ?? '';
      if (nextFile !== file) {
        setFile(nextFile);
        setSectionError('');
        setSelected('');
        setDraft(null);
      }
      return;
    }
    const nextFile = selectedSoe.datasetFiles.includes(file) ? file : selectedSoe.datasetFiles[0] ?? '';
    if (nextFile !== file) {
      setFile(nextFile);
      setSectionError('');
      setSelected('');
      setDraft(null);
    }
  }, [bookMax, file, selectedSoe]);

  const soeKey = selectedSoe?.id ?? '';
  const datasetKey = selectedSoe?.datasetFiles.join('|') ?? '';
  useEffect(() => {
    if (!soeKey) return;
    setAccessChoice(loadAccessChoice(soeKey));
  }, [soeKey]);
  useEffect(() => {
    if (!soeKey) {
      setBookMax(undefined);
      return;
    }
    let cancelled = false;
    setBookMax(undefined);
    const names = datasetKey.split('|').filter(Boolean);
    void Promise.all(names.map(async (name) => {
      const result = await window.mmg.soe.section(soeKey, name);
      return result.ok ? result.records : [];
    })).then((groups) => {
      if (cancelled) return;
      let present = false;
      let max = 0;
      for (const records of groups) {
        for (const record of records) {
          if (!Object.prototype.hasOwnProperty.call(record, 'firstMention')) continue;
          present = true;
          const mention = mentionNumber(record.firstMention);
          if (mention > max) max = mention;
        }
      }
      setBookMax(present ? max : null);
    });
    return () => {
      cancelled = true;
    };
  }, [datasetKey, soeKey]);
  useEffect(() => {
    if (bookMax === undefined || !section) return;
    let max = bookMax ?? 0;
    let present = bookMax !== null;
    for (const record of section.records) {
      if (!Object.prototype.hasOwnProperty.call(record, 'firstMention')) continue;
      present = true;
      const mention = mentionNumber(record.firstMention);
      if (mention > max) max = mention;
    }
    const next = present ? max : bookMax;
    if (next !== bookMax) setBookMax(next);
  }, [bookMax, section]);
  useEffect(() => {
    if (!soeKey || !file || file === ACCESS_FILE) return;
    let cancelled = false;
    setSelected('');
    setDraft(null);
    setCreating(false);
    setSectionError('');
    const requestFile = file;
    void window.mmg.soe.section(soeKey, requestFile).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setSection(null);
        setSectionError(result.message);
        flashStatus(result.message, 'warning');
        return;
      }
      if (result.file !== requestFile) return;
      setSection(result);
    });
    return () => {
      cancelled = true;
    };
  }, [soeKey, file]);

  useEffect(() => {
    if (!selectedSoe || panel !== 'assets') return;
    void window.mmg.soe.assets(selectedSoe.id).then((result) => {
      if (result.ok) setAssets(result.assets);
    });
  }, [selectedSoe, panel]);

  const accessValue = bookMax == null ? 'show-all' : shownAccessChoice(accessChoice, bookMax);
  const readerBook = bookMax == null ? null : readerCeiling(accessValue, bookMax);
  const rows = useMemo(() => {
    if (!section || section.file !== file) return [];
    const source = panel === 'preview' && readerBook !== null ? applyReaderAccess(section.records, readerBook) : section.records;
    const needle = query.trim().toLowerCase();
    const filtered = source
      .map((record, index) => ({ record, identity: identityOf(record, section.identityField, index) }))
      .filter(({ record }) => !needle || JSON.stringify(record).toLowerCase().includes(needle));
    const direction = sortDir === 'asc' ? 1 : -1;
    const sorted = [...filtered].sort((a, b) => direction * sortValue(a, section, sortKey).localeCompare(sortValue(b, section, sortKey), undefined, { sensitivity: 'base', numeric: true }));
    const seen = new Map<string, number>();
    return sorted.map((row) => {
      const occurrence = seen.get(row.identity) ?? 0;
      seen.set(row.identity, occurrence + 1);
      return { ...row, key: `${section.file}:${row.identity}:${occurrence}` };
    });
  }, [file, panel, query, readerBook, section, sortDir, sortKey]);

  useEffect(() => {
    setPage(1);
  }, [accessChoice, file, pageSize, query, sortDir, sortKey, soeId]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = rows.length === 0 ? 0 : (currentPage - 1) * pageSize;
  const pageRows = rows.slice(pageStart, pageStart + pageSize);
  const filtersDirty = Boolean(query.trim()) || sortKey !== 'title' || sortDir !== 'asc' || (panel !== 'records' && panel !== 'preview');

  function toggleSort(column: string) {
    const key = column as SortKey;
    if (sortKey === key) setSortDir((dir) => dir === 'asc' ? 'desc' : 'asc');
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function choose(identity: string, record: Record<string, unknown>, nextOccurrence = 0) {
    setSelected(identity);
    setOccurrence(nextOccurrence);
    setDraft(structuredClone(record));
    setCreating(false);
    setAdding(false);
  }

  function startNewRecord() {
    if (!section || section.file !== file || file === ACCESS_FILE) return;
    setCreating(true);
    setSelected('');
    setOccurrence(0);
    setDraft(blankRecord(section));
    setAdding(false);
  }

  function openRow(record: Record<string, unknown>) {
    if (!section) return;
    const place = recordPlace(section.records, record, section.identityField);
    choose(place.identity, record, place.occurrence);
  }

  async function saveDraft() {
    if (!selectedSoe || !section || !draft || (!creating && !selected)) return;
    const record = trimIdentity(draft, section.identityField);
    if (creating && !identityReady(record, section.identityField)) {
      flashStatus(`Enter ${section.identityField} before saving this new record.`, 'warning');
      return;
    }
    setBusy(true);
    if (creating) {
      const result = await window.mmg.soe.createRecord({
        id: selectedSoe.id,
        file: section.file,
        record,
        expectedSha: section.sha256,
      });
      setBusy(false);
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      const created = result.records[result.records.length - 1];
      setSection({ ...section, sha256: result.sha256, records: result.records });
      if (created) {
        const place = recordPlace(result.records, created, section.identityField);
        setSelected(place.identity);
        setOccurrence(place.occurrence);
        setDraft(structuredClone(created));
      }
      setCreating(false);
      flashStatus('Saved in the working copy. The bucket was not changed.', 'success');
      return;
    }
    const result = await window.mmg.soe.saveRecord({
      id: selectedSoe.id,
      file: section.file,
      identity: selected,
      occurrence,
      record,
      expectedSha: section.sha256,
    });
    setBusy(false);
    if (!result.ok) {
      flashStatus(result.message, 'warning');
      return;
    }
    setSection({ ...section, sha256: result.sha256, records: result.records });
    flashStatus('Saved in the working copy. The bucket was not changed.', 'success');
  }

  async function removeRecord() {
    if (!selectedSoe || !section || !selected) return;
    if (!window.confirm('Remove this record from the working copy?')) return;
    const result = await window.mmg.soe.deleteRecord({
      id: selectedSoe.id,
      file: section.file,
      identity: selected,
      occurrence,
      expectedSha: section.sha256,
    });
    if (!result.ok) {
      flashStatus(result.message, 'warning');
      return;
    }
    setSection({ ...section, sha256: result.sha256, records: result.records });
    setDraft(null);
    setSelected('');
  }

  async function run(action: 'refresh' | 'publish') {
    if (!selectedSoe) return;
    setBusy(true);
    const result = action === 'refresh' ? await window.mmg.soe.refresh(selectedSoe.id) : await window.mmg.soe.publish(selectedSoe.id);
    setReport(result);
    setPanel('sync');
    setBusy(false);
    flashStatus(result.message, result.ok ? 'success' : 'warning');
    if (result.ok && file) {
      const next = await window.mmg.soe.section(selectedSoe.id, file);
      if (next.ok) setSection(next);
      const listed = await window.mmg.soe.list();
      if (listed.ok) setSoes(listed.soes);
    }
  }

  async function onImportFile(fileList: FileList | null) {
    const picked = fileList?.[0];
    if (!picked || !selectedSoe) return;
    const bytes = new Uint8Array(await picked.arrayBuffer());
    let binary = '';
    bytes.forEach((value) => {
      binary += String.fromCharCode(value);
    });
    const result = await window.mmg.soe.importAsset({
      id: selectedSoe.id,
      publicPath: publicPath.endsWith('/') ? `${publicPath}${picked.name}` : publicPath,
      bytesBase64: btoa(binary),
    });
    if (!result.ok) {
      flashStatus(result.message, 'warning');
      return;
    }
    const listed = await window.mmg.soe.assets(selectedSoe.id);
    if (listed.ok) setAssets(listed.assets);
    flashStatus('Attached to the working copy. Existing paths were left as they are.', 'success');
  }

  async function openAsset(asset: SoeAssetDto) {
    if (!selectedSoe) return;
    const materialized = asset.absolutePath
      ? { ok: true as const, absolutePath: asset.absolutePath, publicPath: asset.publicPath }
      : await window.mmg.soe.materializeAsset(selectedSoe.id, asset.publicPath);
    if (!materialized.ok) {
      flashStatus(materialized.message, 'warning');
      return;
    }
    setPreview(await window.mmg.shell.previewLocalFile(materialized.absolutePath));
  }

  async function createSoe() {
    setBusy(true);
    const result = await window.mmg.soe.create({
      ...form,
      files: form.files.split(',').map((item) => item.trim()).filter(Boolean),
    });
    setBusy(false);
    if (!result.ok) {
      flashStatus(result.message, 'warning');
      return;
    }
    setAdding(false);
    await reloadList(result.soe.id);
  }

  const navFiles = selectedSoe
    ? orderedSections(
      bookMax == null || selectedSoe.datasetFiles.some((name) => sectionStem(name) === 'access')
        ? selectedSoe.datasetFiles
        : [...selectedSoe.datasetFiles, ACCESS_FILE],
    )
    : [];
  const heading = panel === 'assets' ? 'Assets' : panel === 'sync' ? 'Sync' : sectionLabel(file || 'records');
  const recordNoun = singularLabel(heading);
  const canAddRecord = !draft && !adding && file !== ACCESS_FILE && panel !== 'assets' && panel !== 'sync' && section?.file === file;
  const shown = panel === 'assets' ? assets.length : panel === 'sync' ? 1 : rows.length;

  return (
    <div className="journal-page">
      <div className="page-head">
        <div className="journal-list-titlebar">
          <PageTitle hint="Working copies stay in this library. Load and publish talk only to the selected bucket.">
            {selectedSoe?.title || 'SOE'}
          </PageTitle>
          <div className="journal-title-actions">
            <button type="button" className={`btn icon${busy ? ' is-busy' : ''}`} title="Load from bucket" aria-label="Load from bucket" disabled={busy || !selectedSoe} onClick={() => void run('refresh')}>
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button type="button" className="btn icon" title="Publish isolated snapshot" aria-label="Publish isolated snapshot" disabled={busy || !selectedSoe} onClick={() => void run('publish')}>
              <CloudUpload size={15} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
          <label className="journal-blog-picker">
            Codex
            <select aria-label="Codex" value={selectedSoe?.id ?? ''} onChange={(event) => navigate(`/soe/${event.target.value}`)}>
              {soes.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
          <div className="journal-blog-actions">
            <button type="button" className="btn icon" title="Edit Codex" aria-label="Edit Codex" disabled={!selectedSoe} onClick={() => navigate(`/soe/${selectedSoe?.id}/configure`)}>
              <Pencil size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button type="button" className="btn icon" title="Open site" aria-label="Open site" disabled={!selectedSoe?.siteOrigin} onClick={() => void window.mmg.shell.openExternalUrl(selectedSoe?.siteOrigin ?? '')}>
              <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button type="button" className="btn icon" title="Assets" aria-label="Assets" onClick={() => { setPanel('assets'); setDraft(null); setAdding(false); }}>
              <Images size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button type="button" className="btn icon" title="Add SOE" aria-label="Add SOE" onClick={() => { setAdding(true); setDraft(null); setPanel('records'); }}>
              <BookPlus size={15} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </div>
      </div>
      {loadError ? <p className="page-sub">{loadError}</p> : null}
      <section className="panel journal-list-panel">
        {selectedSoe && !adding ? (
          <nav className="soe-nav" aria-label="Sections">
            {navFiles.map((name) => {
              const Icon = sectionIcon(name);
              const current = name === file && panel !== 'assets' && panel !== 'sync';
              return (
                <button
                  key={name}
                  type="button"
                  className={current ? 'is-on' : ''}
                  aria-current={current ? 'page' : undefined}
                  onClick={() => {
                    setFile(name);
                    setSectionError('');
                    setSelected('');
                    setDraft(null);
                    setCreating(false);
                    setPanel((open) => open === 'records' || open === 'preview' ? open : loadSoeView());
                  }}
                >
                  <Icon size={15} strokeWidth={1.75} aria-hidden />
                  {sectionLabel(name)}
                </button>
              );
            })}
          </nav>
        ) : null}
        <div className="toolbar soe-section-bar">
          <div className="soe-section-title">
            <h3>{draft ? text(draft[section?.titleField ?? 'title']) || (creating ? `New ${recordNoun}` : selected) : heading}</h3>
            {canAddRecord ? (
              <ActionTip tip={`New ${recordNoun}`}>
                <button type="button" className="btn icon soe-add-record" aria-label={`New ${recordNoun}`} disabled={busy} onClick={startNewRecord}>
                  <Plus size={16} strokeWidth={2} aria-hidden />
                </button>
              </ActionTip>
            ) : null}
            {draft || ((panel === 'records' || panel === 'preview') && section?.file !== file) ? null : <span className="badge info">{shown} shown</span>}
            {draft ? (
              <button type="button" className="btn soe-back" onClick={() => { setDraft(null); setSelected(''); setCreating(false); }}>Back to list</button>
            ) : null}
          </div>
          {draft || adding || file === ACCESS_FILE ? null : (
            <div className="filters soe-section-filter">
              <input type="search" value={query} placeholder="Filter title, id, or text" aria-label="Filter records" onChange={(event) => setQuery(event.target.value)} />
              <button type="button" className="btn" disabled={!filtersDirty} onClick={() => { setQuery(''); setSortKey('title'); setSortDir('asc'); setPanel((current) => current === 'preview' ? current : 'records'); }}>Reset</button>
            </div>
          )}
          <div className="soe-view-switch" role="tablist" aria-label="View">
            {VIEW_CHOICES.map((choice) => (
              <ActionTip key={choice.id} tip={choice.label}>
                <button
                  type="button"
                  role="tab"
                  className={`btn icon${panel === choice.id ? ' primary' : ''}`}
                  aria-label={choice.label}
                  aria-selected={panel === choice.id}
                  onClick={() => {
                    setPanel(choice.id);
                    if (choice.id === 'records' || choice.id === 'preview') storeSoeView(choice.id);
                  }}
                >
                  <choice.icon size={15} strokeWidth={1.75} aria-hidden />
                </button>
              </ActionTip>
            ))}
          </div>
        </div>
        {draft && section ? (
          <div className="journal-settings">
            <SoeFields record={draft} identityField={section.identityField} lockIdentity={!creating} onChange={setDraft} />
            <div className="journal-title-actions" style={{ marginTop: 8 }}>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void saveDraft()}>Save</button>
              {creating ? null : <button type="button" className="btn" onClick={() => void removeRecord()}>Remove</button>}
            </div>
            <details style={{ marginTop: 12 }}>
              <summary>JSON</summary>
              <textarea
                style={{ width: '100%', minHeight: 160, marginTop: 8 }}
                value={JSON.stringify(draft, null, 2)}
                onChange={(event) => {
                  try {
                    const parsed = JSON.parse(event.target.value) as Record<string, unknown>;
                    if (creating || identityOf(parsed, section.identityField, 0) === selected) setDraft(parsed);
                  } catch {
                    // Keep the last valid record until the JSON parses.
                  }
                }}
              />
            </details>
          </div>
        ) : adding ? (
          <div className="journal-settings">
            <div className="journal-settings-grid">
              <label className="form-field">Name<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
              <label className="form-field">Bucket<input value={form.bucket} onChange={(event) => setForm({ ...form, bucket: event.target.value })} /></label>
              <label className="form-field">Namespace<input value={form.namespace} onChange={(event) => setForm({ ...form, namespace: event.target.value })} /></label>
              <label className="form-field">Site<input value={form.siteOrigin} onChange={(event) => setForm({ ...form, siteOrigin: event.target.value })} /></label>
              <label className="form-field">Endpoint<input value={form.endpoint} placeholder="https://<account>.r2.cloudflarestorage.com" onChange={(event) => setForm({ ...form, endpoint: event.target.value })} /></label>
              <label className="form-field span-2">Dataset files<input value={form.files} onChange={(event) => setForm({ ...form, files: event.target.value })} /></label>
            </div>
            <div className="journal-title-actions">
              <button type="button" className="btn primary" disabled={busy} onClick={() => void createSoe()}>Create</button>
              <button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <>
            {file === ACCESS_FILE ? (
              bookMax == null ? <div className="empty">Loading records…</div> : (
                <AccessBoard books={bookMax} value={accessValue} onChange={(value) => {
                  setAccessChoice(value);
                  if (soeKey) storeAccessChoice(soeKey, value);
                }} />
              )
            ) : panel === 'records' || panel === 'preview' ? (
              sectionError ? (
                <div className="empty">{sectionError}</div>
              ) : section?.file !== file ? (
                <div className="empty">Loading records…</div>
              ) : panel === 'preview' ? (
                <SoePreview
                  key={section.file}
                  file={section.file}
                  slug={selectedSoe?.slug ?? ''}
                  soeId={selectedSoe?.id ?? ''}
                  datasetFiles={selectedSoe?.datasetFiles ?? []}
                  records={section.records}
                  kind={section.kind}
                  query={query}
                  readerBook={readerBook}
                  focusId={previewFocus}
                  sha256={section.sha256}
                  identityField={section.identityField}
                  onOpen={(nextFile, id) => {
                    setPreviewFocus(id);
                    setPanel('preview');
                    storeSoeView('preview');
                    if (nextFile !== file) {
                      setFile(nextFile);
                      setSectionError('');
                    }
                  }}
                  onEdit={(identity, record, nextOccurrence) => choose(identity, record, nextOccurrence)}
                  onSaved={(nextRecords, sha256) => {
                    const savedFile = section.file;
                    setSection((current) => current && current.file === savedFile ? { ...current, records: nextRecords, sha256 } : current);
                  }}
                />
              ) : rows.length === 0 ? (
                <div className="empty">
                  This section has no local records. The working copy is loaded from the bucket, and this Codex has not been loaded yet.
                  <div className="toolbar" style={{ marginTop: 12 }}>
                    <button type="button" className="btn primary" disabled={busy || !selectedSoe} onClick={() => void run('refresh')}>Load from bucket</button>
                    <button type="button" className="btn" disabled={!selectedSoe} onClick={() => navigate(`/soe/${selectedSoe?.id}/configure`)}>Edit Codex</button>
                  </div>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table journal-table">
                    <thead>
                      <tr>
                        <SortableTh label="Title" column="title" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                        <SortableTh label="Id" column="id" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                        <SortableTh label="Detail" column="detail" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                        <th>Summary</th>
                      </tr>
                    </thead>
                    <tbody key={file}>
                      {pageRows.map(({ record, identity, key }) => (
                        <tr key={key} className="journal-article-row" tabIndex={0} aria-label={`Open ${identity}`} onClick={() => openRow(record)} onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return;
                          event.preventDefault();
                          openRow(record);
                        }}>
                          <td>{titleOf(record, section?.titleField ?? 'title')}</td>
                          <td><code>{identity}</code></td>
                          <td>{detailOf(record) === '—' ? '—' : <span className="badge info">{detailOf(record)}</span>}</td>
                          <td className="soe-clip">{summaryOf(record)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}
            {panel === 'assets' ? (
              assets.length === 0 ? (
                <div className="empty">No assets in the working copy yet. Load the bucket, or attach a file below.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table journal-table">
                    <thead>
                      <tr>
                        <th>Path</th>
                        <th>Cached</th>
                        <th>Bytes</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {assets.map((asset) => (
                        <tr key={asset.publicPath} className="journal-article-row" tabIndex={0} onClick={() => void openAsset(asset)}>
                          <td><code>{asset.publicPath}</code></td>
                          <td>{asset.cached ? <span className="badge info">cached</span> : <span className="badge">remote</span>}</td>
                          <td>{asset.bytes ?? '—'}</td>
                          <td>
                            <button type="button" className="btn icon" title="Open on the site" aria-label="Open on the site" onClick={(event) => {
                              event.stopPropagation();
                              void window.mmg.shell.openExternalUrl(`${(selectedSoe?.siteOrigin ?? '').replace(/\/$/, '')}${asset.publicPath}`);
                            }}>
                              <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}
            {panel === 'assets' ? (
              <div className="filters soe-follow">
                <input aria-label="Public path" value={publicPath} onChange={(event) => setPublicPath(event.target.value)} />
                <label className="btn">Attach file
                  <input type="file" hidden onChange={(event) => void onImportFile(event.target.files)} />
                </label>
              </div>
            ) : null}
            {panel === 'sync' && selectedSoe ? (
              <div className="table-wrap">
                <table className="table journal-table">
                  <tbody>
                    <tr><td>Bucket</td><td><code>{selectedSoe.bucket}</code></td></tr>
                    <tr><td>Namespace</td><td><code>{selectedSoe.namespace}</code></td></tr>
                    <tr><td>Isolated prefix</td><td><code>{selectedSoe.namespace}/mcc-verify</code></td></tr>
                    <tr><td>Source generation</td><td>{selectedSoe.sourceGeneration ?? 'not loaded'}</td></tr>
                    <tr><td>Isolated generation</td><td>{selectedSoe.isolatedGeneration ?? 'none'}</td></tr>
                    <tr><td>Last result</td><td>{report?.message ?? 'Load reads the live bucket. Publish writes the isolated prefix and leaves the live index in place.'}</td></tr>
                    <tr><td>Objects</td><td>{report ? `${report.uploadedObjects ?? 0} uploaded, ${report.reusedObjects ?? 0} reused, ${report.uploadedBytes ?? 0} bytes` : '—'}</td></tr>
                    <tr><td>Changed datasets</td><td>{(report?.changedDatasets ?? []).join(', ') || '—'}</td></tr>
                    <tr><td>Conflicts</td><td>{(report?.conflicts ?? []).join(', ') || '—'}</td></tr>
                  </tbody>
                </table>
              </div>
            ) : null}
            {preview?.ok && preview.kind === 'image' ? <img className="soe-preview soe-follow" alt="" src={preview.dataUrl} /> : null}
            {preview?.ok && preview.kind === 'pdf' ? <div className="soe-follow"><PdfPreviewFrame dataUrl={preview.dataUrl} title={preview.fileName} /></div> : null}
            {preview?.ok && preview.kind === 'html' ? (
              <div className="soe-follow">
                <HtmlPreviewFrame dataUrl={preview.dataUrl} fileName={preview.fileName} viewMode={htmlMode} onViewModeChange={setHtmlMode} />
              </div>
            ) : null}
            {panel === 'records' && rows.length > 0 && !draft ? (
              <div className="journal-pagination">
                <span className="journal-page-range">{pageStart + 1}–{pageStart + pageRows.length} of {rows.length}</span>
                <div className="journal-page-buttons">
                  <button type="button" className="btn" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
                  {pageWindow(currentPage, pageCount).map((item, index) => item === 'gap' ? (
                    <span key={`gap-${index}`} className="journal-page-gap" aria-hidden>…</span>
                  ) : (
                    <button key={item} type="button" className={`btn${item === currentPage ? ' primary' : ''}`} aria-current={item === currentPage ? 'page' : undefined} onClick={() => setPage(item)}>{item}</button>
                  ))}
                  <button type="button" className="btn" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
                </div>
                <label className="journal-page-size">
                  <select aria-label="Records per page" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value) as (typeof PAGE_SIZES)[number])}>
                    {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                  </select>
                  per page
                </label>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function SoeFields({
  record,
  identityField,
  lockIdentity,
  onChange,
}: {
  record: Record<string, unknown>;
  identityField: string;
  lockIdentity: boolean;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const set = (key: string, value: unknown) => onChange({ ...record, [key]: value });
  return (
    <div className="journal-settings-grid">
      {Object.keys(record).map((key) => {
        const value = record[key];
        const long = typeof value === 'string' && (value.length > 80 || key === 'description' || key === 'definition' || key === 'summary');
        if (key === identityField && lockIdentity) {
          return <label key={key} className="form-field">{key}<input value={String(value ?? '')} readOnly /></label>;
        }
        if (key === 'role' && (typeof value === 'string' || value == null)) {
          const current = typeof value === 'string' ? value : '';
          return (
            <label key={key} className="form-field">Role
              <select value={current} onChange={(event) => set(key, event.target.value)}>
                {!ROLE_LABELS.includes(current) && current ? <option value={current}>{current}</option> : null}
                {ROLE_LABELS.map((role) => <option key={role} value={role}>{role}</option>)}
                <option value="">Other</option>
              </select>
            </label>
          );
        }
        if (typeof value === 'string') {
          const identity = key === identityField && !lockIdentity;
          return (
            <label key={key} className={`form-field${long ? ' span-2' : ''}`}>{key}
              {long ? <textarea value={value} onChange={(event) => set(key, event.target.value)} /> : <input value={value} placeholder={identity ? 'Required' : undefined} autoFocus={identity} onChange={(event) => set(key, event.target.value)} />}
            </label>
          );
        }
        if (typeof value === 'number') {
          return <label key={key} className="form-field">{key}<input type="number" value={value} onChange={(event) => set(key, Number(event.target.value))} /></label>;
        }
        if (typeof value === 'boolean') {
          return <label key={key} className="form-field filter-toggle"><input type="checkbox" checked={value} onChange={(event) => set(key, event.target.checked)} /> {key}</label>;
        }
        if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
          return (
            <fieldset key={key} className="span-2 soe-values">
              <legend>{key}</legend>
              {value.map((item, index) => (
                <input key={`${key}-${index}`} value={item} onChange={(event) => {
                  const next = value.slice();
                  next[index] = event.target.value;
                  set(key, next);
                }} />
              ))}
              <button type="button" className="btn" onClick={() => set(key, [...value, ''])}>Add {key}</button>
            </fieldset>
          );
        }
        if (key === 'relatedDocuments' && Array.isArray(value)) {
          return (
            <fieldset key={key} className="span-2">
              <legend>Relationships</legend>
              {value.map((item, index) => {
                const reference = item && typeof item === 'object' ? item as { type?: string; id?: string } : {};
                return (
                  <div key={`${key}-${index}`} className="soe-relation">
                    <input value={reference.type ?? ''} placeholder="type" aria-label={`Relationship ${index + 1} type`} onChange={(event) => {
                      const next = value.slice();
                      next[index] = { ...reference, type: event.target.value };
                      set(key, next);
                    }} />
                    <input value={reference.id ?? ''} placeholder="id" aria-label={`Relationship ${index + 1} id`} onChange={(event) => {
                      const next = value.slice();
                      next[index] = { ...reference, id: event.target.value };
                      set(key, next);
                    }} />
                  </div>
                );
              })}
            </fieldset>
          );
        }
        return <label key={key} className="form-field span-2">{key}<textarea readOnly value={JSON.stringify(value)} /></label>;
      })}
    </div>
  );
}

function sortValue(
  row: { record: Record<string, unknown>; identity: string },
  section: Extract<SoeSectionDto, { ok: true }>,
  key: SortKey,
): string {
  if (key === 'id') return row.identity;
  if (key === 'detail') return detailOf(row.record);
  return titleOf(row.record, section.titleField);
}

function pageWindow(current: number, count: number): Array<number | 'gap'> {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const wanted = [1, count, current - 1, current, current + 1].filter((page) => page >= 1 && page <= count);
  const pages = [...new Set(wanted)].sort((a, b) => a - b);
  const window: Array<number | 'gap'> = [];
  for (const page of pages) {
    const previous = window[window.length - 1];
    if (typeof previous === 'number' && page - previous > 1) window.push('gap');
    window.push(page);
  }
  return window;
}

function blankRecord(section: { kind: string; identityField: string; titleField: string; records: Array<Record<string, unknown>> }): Record<string, unknown> {
  const sample = section.records.find((record) => record && typeof record === 'object' && !Array.isArray(record));
  const shaped: Record<string, unknown> = sample
    ? blankValue(sample) as Record<string, unknown>
    : section.kind === 'categories'
      ? { group: '', subgroups: [] }
      : { [section.identityField]: '', [section.titleField]: '' };
  const next: Record<string, unknown> = {
    [section.identityField]: section.identityField === 'number' ? nextNumber(section.records, section.identityField) : '',
  };
  if (section.titleField !== section.identityField) next[section.titleField] = typeof shaped[section.titleField] === 'string' ? shaped[section.titleField] : '';
  for (const [key, value] of Object.entries(shaped)) {
    if (!(key in next)) next[key] = value;
  }
  return next;
}

function blankValue(value: unknown): unknown {
  if (typeof value === 'string') return '';
  if (typeof value === 'number') return 0;
  if (typeof value === 'boolean') return false;
  if (Array.isArray(value)) return [];
  if (value && typeof value === 'object') {
    const next: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) next[key] = blankValue(entry);
    return next;
  }
  return null;
}

function trimIdentity(record: Record<string, unknown>, field: string): Record<string, unknown> {
  const value = record[field];
  if (typeof value !== 'string') return record;
  const trimmed = value.trim();
  return trimmed === value ? record : { ...record, [field]: trimmed };
}

function identityReady(record: Record<string, unknown>, field: string): boolean {
  const value = record[field];
  if (typeof value === 'string') return value.trim().length > 0;
  return typeof value === 'number' && Number.isFinite(value);
}

function nextNumber(records: Array<Record<string, unknown>>, field: string): number {
  let max = 0;
  for (const record of records) {
    const value = record[field];
    if (typeof value === 'number' && Number.isFinite(value) && value > max) max = value;
  }
  return max + 1;
}

function singularLabel(label: string): string {
  if (label.endsWith('ies')) return `${label.slice(0, -3)}y`;
  if (label.endsWith('s') && !label.endsWith('ss')) return label.slice(0, -1);
  return label;
}

function identityOf(record: Record<string, unknown>, field: string, index: number): string {
  const primary = record[field];
  if (typeof primary === 'string' && primary.trim()) return primary;
  if (typeof primary === 'number' && Number.isFinite(primary)) return String(primary);
  if (typeof record.id === 'string') return record.id;
  return `index:${index}`;
}

function titleOf(record: Record<string, unknown>, titleField: string): string {
  return text(record[titleField]) || text(record.name) || text(record.term) || text(record.title) || 'Untitled';
}

function detailOf(record: Record<string, unknown>): string {
  return text(record.role) || text(record.dateDecimal) || text(record.group) || '—';
}

function summaryOf(record: Record<string, unknown>): string {
  const summary = text(record.description) || text(record.definition) || text(record.summary);
  const affiliation = Array.isArray(record.affiliation) ? record.affiliation.filter((item) => typeof item === 'string').join(', ') : '';
  return [summary, affiliation].filter(Boolean).join(' · ') || '—';
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return '';
}

const SECTION_NAV: Array<{ stem: string; label: string; icon: LucideIcon }> = [
  { stem: 'saga', label: 'Saga', icon: BookOpen },
  { stem: 'history', label: 'History', icon: Landmark },
  { stem: 'timeline', label: 'Timeline', icon: Clock },
  { stem: 'glossary', label: 'Glossary', icon: BookText },
  { stem: 'characters', label: 'Characters', icon: Users },
  { stem: 'factions', label: 'Factions', icon: Flag },
  { stem: 'magocracy', label: 'Magocracy', icon: Flag },
  { stem: 'metaphysics', label: 'Metaphysics', icon: Brain },
  { stem: 'philosophy', label: 'Philosophy', icon: Brain },
  { stem: 'artifacts', label: 'Artifacts', icon: Sparkles },
  { stem: 'technology', label: 'Technology', icon: Cpu },
  { stem: 'taxonomy', label: 'Taxonomy', icon: Atom },
  { stem: 'ontology', label: 'Ontology', icon: Atom },
  { stem: 'mythology', label: 'Mythology', icon: Pyramid },
  { stem: 'religion', label: 'Religion', icon: Pyramid },
  { stem: 'culture', label: 'Culture', icon: Heart },
  { stem: 'sociology', label: 'Sociology', icon: Users },
  { stem: 'legislation', label: 'Legislation', icon: Scale },
  { stem: 'stratum', label: 'Stratum', icon: Layers },
  { stem: 'archives', label: 'Archive', icon: Files },
  { stem: 'documents', label: 'Documents', icon: Files },
  { stem: 'html', label: 'HTML', icon: FileText },
  { stem: 'pdf', label: 'PDF', icon: ScrollText },
  { stem: 'access', label: 'Access', icon: Key },
];

function ActionTip({ tip, children }: { tip: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);
  const show = () => {
    const rect = anchor.current?.getBoundingClientRect();
    if (!rect) return;
    setBox({ left: Math.max(8, rect.left + rect.width / 2), top: rect.bottom + 6 });
  };
  return (
    <span className="action-tip" ref={anchor} onMouseEnter={show} onMouseLeave={() => setBox(null)} onFocusCapture={show} onBlurCapture={() => setBox(null)}>
      {children}
      {box ? <span className="action-tip-bubble" style={{ left: box.left, top: box.top, transform: 'translateX(-50%)' }} role="tooltip">{tip}</span> : null}
    </span>
  );
}

function sectionStem(file: string): string {
  return file.replace(/\.en\.json$/, '').replace(/^!/, '');
}

function sectionLabel(file: string): string {
  const stem = sectionStem(file);
  const known = SECTION_NAV.find((item) => item.stem === stem);
  if (known) return known.label;
  if (stem === 'summary') return 'Summary';
  return stem.split('-').filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

function sectionIcon(file: string): LucideIcon {
  const stem = sectionStem(file);
  return SECTION_NAV.find((item) => item.stem === stem)?.icon
    ?? (stem.endsWith('categories') ? FolderTree : stem === 'summary' ? Library : Boxes);
}

function orderedSections(files: string[]): string[] {
  const rank = (file: string) => {
    const stem = sectionStem(file);
    const index = SECTION_NAV.findIndex((item) => item.stem === stem);
    if (index >= 0) return index;
    if (stem.endsWith('categories') || stem === 'summary') return SECTION_NAV.length + 1;
    return SECTION_NAV.length;
  };
  return [...files].sort((left, right) => rank(left) - rank(right) || sectionLabel(left).localeCompare(sectionLabel(right)));
}

function mentionNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return 0;
}

function shownAccessChoice(choice: string, books: number): string {
  if (choice === 'first-visit' || choice === 'show-all') return choice;
  const match = /^book-(\d+)$/.exec(choice);
  if (!match) return 'show-all';
  const book = Number(match[1]);
  return book >= 1 && book <= books ? choice : 'show-all';
}

function readerCeiling(choice: string, books: number): number | null {
  if (choice === 'first-visit') return 0;
  const match = /^book-(\d+)$/.exec(choice);
  if (!match) return null;
  const book = Number(match[1]);
  return book >= 1 && book <= books ? book : null;
}

function AccessBoard({ books, value, onChange }: { books: number; value: string; onChange: (value: string) => void }) {
  const levels = [
    { id: 'first-visit', title: 'First Visit', description: "I haven't read any books yet" },
    ...Array.from({ length: Math.max(0, books) }, (_, index) => ({
      id: `book-${index + 1}`,
      title: `Book ${index + 1}`,
      description: `Content through Book ${index + 1}`,
    })),
  ];
  return (
    <div className="soe-access">
      <h2>Access Level</h2>
      <p className="soe-access-lead">To avoid spoilers, the Codex will only show you content relevant to the books you've read. Please select the highest book you have completed.</p>
      <div className="soe-access-grid" role="radiogroup" aria-label="Access level">
        {levels.map((level) => (
          <AccessChoice key={level.id} id={level.id} title={level.title} description={level.description} selected={value === level.id} onChange={onChange} />
        ))}
        <AccessChoice
          id="show-all"
          title="Show All"
          description="Warning: This will reveal all content and may contain major spoilers for the entire series."
          selected={value === 'show-all'}
          warn
          wide
          onChange={onChange}
        />
      </div>
      <p className="soe-access-note">Your selection is saved for this Codex and applies to Preview. You can change it here at any time.</p>
    </div>
  );
}

function AccessChoice({
  id,
  title,
  description,
  selected,
  warn,
  wide,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  selected: boolean;
  warn?: boolean;
  wide?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={`soe-access-card${selected ? ' is-on' : ''}${warn ? ' is-warn' : ''}${wide ? ' is-wide' : ''}`}
      onClick={() => onChange(id)}
    >
      <span className="soe-access-radio" aria-hidden>{selected ? <i /> : null}</span>
      <span>
        <span className="soe-access-title">
          <strong>{title}</strong>
          {warn ? <TriangleAlert size={14} strokeWidth={1.75} aria-hidden /> : null}
        </span>
        <span>{description}</span>
      </span>
    </button>
  );
}
