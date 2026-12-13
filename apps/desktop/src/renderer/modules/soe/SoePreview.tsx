import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  Atom, BadgeAlert, Blocks, Bomb, BookLock, BookOpen, Boxes, Brain, BrainCircuit, Building2, Calendar, CalendarDays, Check, CircleAlert, Clock, CloudLightning, Coins, CopyPlus, Cpu, Crosshair, Dna, EyeOff, FileExclamationPoint, FilePen, FileText, Filter, Flag, Flame, FlaskConical, Gem, GitBranch, Globe, Handshake, Heart, Info, Key, Landmark, Lightbulb, Lock, MapPin, MessageCircle, Microscope, Network, Palette, Pencil, PenTool, Plus, Scale, ScrollText, Search, Settings, Shield, Skull, Sparkles, SquareCode, Star, Swords, Tag, Telescope, ThumbsDown, ThumbsUp, Trash2, TrendingUp, TriangleAlert, User, UserCheck, Users, Wand2, X, Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { flashStatus } from '../../state/statusBar';

type Rec = Record<string, unknown>;
type Era = { before: string; after: string };
type Catalog = Map<string, Rec[]>;
type PreviewLinksValue = {
  slug: string;
  catalog: Catalog;
  onOpen: (file: string, id: string) => void;
};

const ICONS: Record<string, LucideIcon> = {
  atom: Atom,
  bomb: Bomb,
  book: BookOpen,
  'book-open': BookOpen,
  boxes: Boxes,
  brain: Brain,
  building: Building2,
  'cloud-lightning': CloudLightning,
  cpu: Cpu,
  crosshair: Crosshair,
  flask: FlaskConical,
  heart: Heart,
  key: Key,
  lightbulb: Lightbulb,
  lock: Lock,
  'pen-tool': PenTool,
  scale: Scale,
  scroll: ScrollText,
  shield: Shield,
  wand: Wand2,
  zap: Zap,
};

const PreviewLinks = createContext<PreviewLinksValue>({
  slug: '',
  catalog: new Map(),
  onOpen: () => {},
});

type GlossHit = { id: string; file: string; term: string; category: string; definition: string };
type Lexicon = {
  sectionFile: string;
  fold: Map<string, GlossHit[]>;
  exact: Map<string, GlossHit[]>;
  foldPattern: RegExp | null;
  exactPattern: RegExp | null;
  openTerm: (file: string, id: string) => void;
};
const EMPTY_LEXICON: Lexicon = {
  sectionFile: '',
  fold: new Map(),
  exact: new Map(),
  foldPattern: null,
  exactPattern: null,
  openTerm: () => {},
};
const TermLexicon = createContext<Lexicon>(EMPTY_LEXICON);
const TermHover = createContext<string | null>(null);
type CloneDraft = { token: string; identity: string; occurrence: number; record: Rec };
type CardActionsValue = {
  identityField: string;
  records: Rec[];
  save: (identity: string, record: Rec, occurrence: number) => Promise<boolean>;
  editFull: (identity: string, record: Rec, occurrence: number) => void;
  cloneDraft: CloneDraft | null;
  beginClone: (identity: string, occurrence: number, record: Rec) => void;
  cancelClone: () => void;
  saveClone: (record: Rec) => Promise<boolean>;
};
const CardActions = createContext<CardActionsValue | null>(null);

export function applyReaderAccess(records: Rec[], maxBook: number | null): Rec[] {
  if (maxBook === null) return records;
  const chosen = new Map<string, Rec>();
  for (const record of records) {
    const id = typeof record.id === 'string' ? record.id : '';
    if (!id) continue;
    const current = chosen.get(id);
    if (!current || laterVersion(record, current, maxBook)) chosen.set(id, record);
    else if (!readerVisible(current, maxBook) && readerVisible(record, maxBook)) chosen.set(id, record);
  }
  const seen = new Set<string>();
  const result: Rec[] = [];
  for (const record of records) {
    const id = typeof record.id === 'string' ? record.id : '';
    if (!id) {
      if (readerVisible(record, maxBook)) result.push(record);
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    const pick = chosen.get(id);
    if (pick && readerVisible(pick, maxBook)) result.push(pick);
  }
  return result;
}

function readerVisible(record: Rec, maxBook: number): boolean {
  if (record.isFoundational === true) return true;
  if (!Object.prototype.hasOwnProperty.call(record, 'firstMention')) return true;
  return mentionValue(record.firstMention) <= maxBook;
}

function mentionValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return 0;
}

function laterVersion(next: Rec, current: Rec, maxBook: number): boolean {
  const nextVisible = readerVisible(next, maxBook);
  const currentVisible = readerVisible(current, maxBook);
  if (nextVisible !== currentVisible) return nextVisible;
  const nextFound = next.isFoundational === true;
  const currentFound = current.isFoundational === true;
  if (nextFound !== currentFound) return nextFound;
  const mention = mentionValue(next.firstMention) - mentionValue(current.firstMention);
  if (mention !== 0) return mention > 0;
  return mentionValue(next.dateDecimal) > mentionValue(current.dateDecimal);
}

export function recordPlace(records: Rec[], record: Rec, field: string): { identity: string; occurrence: number } {
  const index = records.indexOf(record);
  const at = index < 0 ? 0 : index;
  const identity = recordIdentity(record, field, at);
  let occurrence = 0;
  for (let cursor = 0; cursor < at; cursor += 1) {
    if (recordIdentity(records[cursor] ?? {}, field, cursor) === identity) occurrence += 1;
  }
  return { identity, occurrence };
}

function recordIdentity(record: Rec, field: string, index: number): string {
  const primary = record[field];
  if (typeof primary === 'string' && primary.trim()) return primary;
  if (typeof primary === 'number' && Number.isFinite(primary)) return String(primary);
  if (typeof record.id === 'string' && record.id.trim()) return record.id;
  if (typeof record.number === 'number') return `number:${record.number}`;
  if (typeof record.group === 'string' && record.group.trim()) return `group:${record.group}`;
  if (typeof record.title === 'string' && record.title.trim()) return `title:${record.title}`;
  return `index:${index}`;
}

export function SoePreview({
  file,
  slug,
  soeId,
  datasetFiles,
  records,
  kind,
  query,
  readerBook = null,
  focusId,
  sha256,
  identityField,
  onOpen,
  onEdit,
  onSaved,
}: {
  file: string;
  slug: string;
  soeId: string;
  datasetFiles: string[];
  records: Rec[];
  kind: 'records' | 'categories';
  query: string;
  readerBook?: number | null;
  focusId: string;
  sha256: string;
  identityField: string;
  onOpen: (file: string, id: string) => void;
  onEdit: (identity: string, record: Rec, occurrence: number) => void;
  onSaved: (records: Rec[], sha256: string) => void;
}) {
  const stem = file.replace(/\.en\.json$/, '').replace(/^!/, '');
  const accent = slug === 'octavian-archives' ? 'amber' : 'cyan';
  const era = eraWords(slug);
  const copy = sectionCopy(stem, slug);
  const readable = useMemo(() => applyReaderAccess(records, readerBook), [readerBook, records]);
  const shown = useMemo(() => filterRecords(readable, query), [query, readable]);
  const mapped = stem === 'technology' || stem === 'artifacts';
  const hasMap = mapped && readable.some((record) => Array.isArray(record.precursors));
  const [surface, setSurface] = useState<'section' | 'map'>('section');
  const [seek, setSeek] = useState('');
  const [chip, setChip] = useState('all');
  const [access, setAccess] = useState('all');
  const narrowed = useMemo(() => {
    const searched = seekCounts(stem, seek) ? filterRecords(shown, seek) : shown;
    const byChip = chip === 'all' ? searched : searched.filter((record) => chipValue(stem, record) === chip);
    if (access === 'all' || !hasAccessFilter(stem)) return byChip;
    return byChip.filter((record) => text(record.accessLevel) === access);
  }, [access, chip, seek, shown, stem]);
  const [catalog, setCatalog] = useState<Catalog>(() => new Map([[file, records]]));
  const visibleCatalog = useMemo(() => {
    if (readerBook === null) return catalog;
    const next = new Map<string, Rec[]>();
    for (const [name, list] of catalog) next.set(name, applyReaderAccess(list, readerBook));
    return next;
  }, [catalog, readerBook]);
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  const lexicon = useMemo(() => buildLexicon(file, stem, visibleCatalog), [file, stem, visibleCatalog]);
  const libraryKey = datasetFiles.join('|');
  useEffect(() => {
    setCatalog((current) => {
      const next = new Map(current);
      next.set(file, records);
      return next;
    });
  }, [file, records]);
  useEffect(() => {
    if (!soeId) return;
    let cancelled = false;
    const names = libraryKey.split('|').filter((name) => name && name !== file);
    void Promise.all(names.map(async (name) => {
      const result = await window.mmg.soe.section(soeId, name);
      return result.ok ? [name, result.records] as const : null;
    })).then((loaded) => {
      if (cancelled) return;
      setCatalog((current) => {
        const next = new Map(current);
        next.set(file, records);
        for (const row of loaded) if (row) next.set(row[0], row[1]);
        return next;
      });
    });
    return () => { cancelled = true; };
  }, [file, libraryKey, records, soeId]);
  useEffect(() => {
    if (!focusId) return;
    document.getElementById(`soe-card-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [focusId, file, shown]);
  useEffect(() => {
    if (!jump) return;
    document.getElementById(`soe-card-${jump.id}`)?.scrollIntoView({ block: 'center' });
  }, [jump, narrowed]);
  const openTerm = (targetFile: string, id: string) => {
    if (targetFile === file) {
      setSeek('');
      setChip('all');
      setAccess('all');
      setJump((current) => ({ id, n: (current?.n ?? 0) + 1 }));
      return;
    }
    onOpen(targetFile, id);
  };
  const [sha, setSha] = useState(sha256);
  useEffect(() => setSha(sha256), [sha256]);
  const [cloneDraft, setCloneDraft] = useState<CloneDraft | null>(null);
  useEffect(() => { setCloneDraft(null); }, [file, soeId]);
  const beginClone = useCallback((identity: string, occurrence: number, record: Rec) => {
    setCloneDraft((current) => {
      if (current && current.identity === identity && current.occurrence === occurrence) return current;
      return { token: `${identity}:${occurrence}:${Date.now()}`, identity, occurrence, record: structuredClone(record) };
    });
  }, []);
  const cancelClone = useCallback(() => setCloneDraft(null), []);
  const saveClone = useCallback(async (record: Rec) => {
    const identity = recordIdentity(record, identityField, 0);
    if (!soeId || !identity || identity.startsWith('index:')) {
      flashStatus(`Enter ${identityField} before saving this copy.`, 'warning');
      return false;
    }
    const result = await window.mmg.soe.createRecord({ id: soeId, file, record, expectedSha: sha });
    if (!result.ok) {
      flashStatus(result.message, 'warning');
      return false;
    }
    setSha(result.sha256);
    onSaved(result.records, result.sha256);
    setCloneDraft(null);
    flashStatus('Saved in the working copy. The bucket was not changed.', 'success');
    return true;
  }, [file, identityField, onSaved, sha, soeId]);
  const saveCard = useCallback(async (identity: string, record: Rec, occurrence: number) => {
    if (!soeId || !identity) {
      flashStatus('This card has no stable id, so it cannot be saved from the preview.', 'warning');
      return false;
    }
    const result = await window.mmg.soe.saveRecord({
      id: soeId,
      file,
      identity,
      occurrence,
      record,
      expectedSha: sha,
    });
    if (!result.ok) {
      flashStatus(result.message, 'warning');
      return false;
    }
    setSha(result.sha256);
    onSaved(result.records, result.sha256);
    flashStatus('Saved in the working copy. The bucket was not changed.', 'success');
    return true;
  }, [file, onSaved, sha, soeId]);

  return (
    <CardActions.Provider value={{ identityField, records, save: saveCard, editFull: onEdit, cloneDraft, beginClone, cancelClone, saveClone }}>
    <PreviewLinks.Provider value={{ slug, catalog: visibleCatalog, onOpen }}>
    <TermLexicon.Provider value={{ ...lexicon, sectionFile: file, openTerm }}>
    <div className={`soe-site is-${accent}${hasMap && surface === 'map' ? ' is-map' : ''}`}>
      <header className="soe-site-head">
        <h2>{surface === 'map' ? 'TECH MAP' : copy.title}</h2>
        <p>{surface === 'map' ? 'Visualize how the story\'s speculative ideas and technologies relate to one another.' : copy.description}</p>
        <p className="soe-site-local">Local working copy. This is the unpublished draft, not the live site.</p>
      </header>
      {hasMap ? (
        <div className="soe-site-switch" role="tablist" aria-label="Website section">
          <button type="button" className={surface === 'section' ? 'is-on' : ''} onClick={() => setSurface('section')}>{copy.title}</button>
          <button type="button" className={surface === 'map' ? 'is-on' : ''} onClick={() => setSurface('map')}>Tech Map</button>
        </div>
      ) : null}
      {hasMap && surface === 'map' ? (
        <TechMap records={readable} onOpen={(id) => {
          setSurface('section');
          window.setTimeout(() => document.getElementById(`soe-card-${id}`)?.scrollIntoView({ block: 'center' }), 0);
        }} />
      ) : (
        <>
          <SectionFinder
            stem={stem}
            records={readable}
            categories={catalog.get('document-categories.en.json') ?? []}
            seek={seek}
            chip={chip}
            access={access}
            onSeek={setSeek}
            onChip={setChip}
            onAccess={setAccess}
          />
          {narrowed.length === 0 ? (
            <div className="soe-site-empty">
              <h3>No matches found</h3>
              <p>{records.length === 0 ? 'This section has no local records yet.' : 'Nothing in the local working copy matches this filter.'}</p>
            </div>
          ) : (
            <SectionBody stem={stem} kind={kind} records={narrowed} era={era} />
          )}
        </>
      )}
    </div>
    </TermLexicon.Provider>
    </PreviewLinks.Provider>
    </CardActions.Provider>
  );
}

function SectionBody({ stem, kind, records, era }: { stem: string; kind: 'records' | 'categories'; records: Rec[]; era: Era }) {
  if (kind === 'categories' || stem.endsWith('-categories')) return <CategoryBoard records={records} />;
  if (stem === 'history') return <HistoryBoard records={byNumber(records, 'dateDecimal')} era={era} />;
  if (stem === 'timeline') return <TimelineBoard records={byNumber(records, 'dateDecimal')} era={era} />;
  if (stem === 'characters') return <CharacterBoard records={byText(records, 'name')} />;
  if (stem === 'factions' || stem === 'magocracy') return <FactionBoard records={byText(records, 'name')} />;
  if (stem === 'glossary' || stem === 'metaphysics') return <GlossaryBoard records={byText(records, 'term')} />;
  if (stem === 'technology' || stem === 'artifacts') return <TechnologyBoard records={byText(records, 'name')} artifacts={stem === 'artifacts'} />;
  if (stem === 'philosophy') return <PhilosophyBoard records={byText(records, 'name')} />;
  if (stem === 'ontology') return <OntologyBoard records={byText(records, 'title')} />;
  if (stem === 'taxonomy') return <TaxonomyBoard records={byText(records, 'name')} />;
  if (stem === 'mythology' || stem === 'religion') return <MythBoard records={byText(records, 'title')} mythology={stem === 'mythology'} />;
  if (stem === 'culture') return <CultureBoard records={byText(records, 'title')} />;
  if (stem === 'sociology') return <SociologyBoard records={byText(records, 'title')} />;
  if (stem === 'legislation') return <LegislationBoard records={byText(records, 'lawName')} />;
  if (stem === 'stratum') return <StratumBoard records={byText(records, 'title')} />;
  if (stem === 'documents' || stem === 'archives' || stem === 'html' || stem === 'pdf') return <DocumentBoard records={byText(records, 'title')} />;
  if (stem === 'saga') return <SagaBoard records={byNumber(records, 'number')} />;
  if (stem === 'summary') return <SummaryBoard records={records} />;
  return <SummaryBoard records={records} />;
}

function PreviewCard({ record, className, children }: { record: Rec; className: string; children: ReactNode }) {
  const actions = useContext(CardActions);
  const instance = useId();
  const [excludeId, setExcludeId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Rec | null>(null);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const onBlocked = useCallback((next: boolean) => setBlocked(next), []);
  const place = actions ? recordPlace(actions.records, record, actions.identityField) : { identity: '', occurrence: 0 };

  function start() {
    setDraft(structuredClone(record));
    setBlocked(false);
    setEditing(true);
  }

  function cancel() {
    setEditing(false);
    setDraft(null);
    setBlocked(false);
  }

  async function save() {
    if (!actions || !draft || saving || blocked) return;
    setSaving(true);
    const ok = await actions.save(place.identity, draft, place.occurrence);
    setSaving(false);
    if (!ok) return;
    setEditing(false);
    setDraft(null);
  }

  function full() {
    if (!actions || saving) return;
    actions.editFull(place.identity, editing && draft ? draft : record, place.occurrence);
  }

  function clone() {
    if (!actions || !place.identity || place.identity.startsWith('index:')) {
      flashStatus('This card has no stable id, so it cannot be copied.', 'warning');
      return;
    }
    actions.beginClone(place.identity, place.occurrence, record);
  }

  const cloneHere = actions?.cloneDraft?.identity === place.identity && actions.cloneDraft.occurrence === place.occurrence
    ? actions.cloneDraft
    : null;

  return (
    <>
    <article
      id={cardId(record)}
      className={`${className}${editing ? ' is-editing' : ''}`}
      onMouseEnter={() => setExcludeId(text(record.id))}
      onMouseLeave={() => setExcludeId(null)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && editing) {
          event.stopPropagation();
          cancel();
        }
      }}
    >
      {actions ? (
        <div className="soe-card-tools">
          {editing ? (
            <button
              type="button"
              className={saving || blocked ? 'is-disabled' : ''}
              aria-disabled={saving || blocked}
              data-tip={blocked ? 'Fix invalid JSON before saving' : 'Save'}
              aria-label={blocked ? 'Fix invalid JSON before saving' : 'Save'}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => { event.stopPropagation(); void save(); }}
            >
              <Check size={15} aria-hidden />
            </button>
          ) : (
            <button type="button" data-tip="In-place edit" aria-label="In-place edit" onClick={(event) => { event.stopPropagation(); start(); }}>
              <Pencil size={15} aria-hidden />
            </button>
          )}
          {editing ? (
            <button type="button" data-tip="Cancel" aria-label="Cancel" onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); cancel(); }}>
              <X size={15} aria-hidden />
            </button>
          ) : (
            <button type="button" data-tip="Clone edit" aria-label="Clone edit" onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); clone(); }}>
              <CopyPlus size={15} aria-hidden />
            </button>
          )}
          <button type="button" data-tip="Full entry edit" aria-label="Full entry edit" onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); full(); }}>
            <FilePen size={15} aria-hidden />
          </button>
        </div>
      ) : null}
      {editing && draft ? (
        <InPlaceEditor key={instance} record={draft} identityField={actions?.identityField ?? 'id'} onChange={setDraft} onError={onBlocked} />
      ) : (
        <TermHover.Provider value={excludeId}>{children}</TermHover.Provider>
      )}
    </article>
    {actions && cloneHere ? (
      <CloneCard
        key={cloneHere.token}
        className={className}
        initial={cloneHere.record}
        identityField={actions.identityField}
        onCancel={actions.cancelClone}
        onSave={actions.saveClone}
      />
    ) : null}
    </>
  );
}

function CloneCard({
  className,
  initial,
  identityField,
  onCancel,
  onSave,
}: {
  className: string;
  initial: Rec;
  identityField: string;
  onCancel: () => void;
  onSave: (record: Rec) => Promise<boolean>;
}) {
  const ref = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const onBlocked = useCallback((next: boolean) => setBlocked(next), []);
  const hasMention = Object.prototype.hasOwnProperty.call(initial, 'firstMention');
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  async function save() {
    if (saving || blocked) return;
    setSaving(true);
    const ok = await onSave(draft);
    if (!ok) setSaving(false);
  }

  return (
    <article
      ref={ref}
      className={`${className} is-editing is-clone`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="soe-card-tools">
        <button
          type="button"
          className={saving || blocked ? 'is-disabled' : ''}
          aria-disabled={saving || blocked}
          data-tip={blocked ? 'Fix invalid JSON before saving' : 'Save'}
          aria-label={blocked ? 'Fix invalid JSON before saving' : 'Save'}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => { event.stopPropagation(); void save(); }}
        >
          <Check size={15} aria-hidden />
        </button>
        <button type="button" data-tip="Cancel" aria-label="Cancel" onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); onCancel(); }}>
          <X size={15} aria-hidden />
        </button>
      </div>
      <InPlaceEditor
        record={draft}
        identityField={identityField}
        focusPath={cloneFocus(initial)}
        hint={hasMention
          ? 'New version. Set First mention to the book where this copy should appear.'
          : 'New version. Saving adds this copy and leaves the original in place.'}
        onChange={setDraft}
        onError={onBlocked}
      />
    </article>
  );
}

function cloneFocus(record: Rec): string | undefined {
  if (Object.prototype.hasOwnProperty.call(record, 'firstMention')) return 'firstMention';
  return orderedKeys(record).find((key) => /description|definition|summary/.test(key));
}

const TITLE_KEYS = new Set(['name', 'title', 'term', 'lawName']);
const ROLE_LABELS = ['protagonist', 'antagonist', 'supporting', 'historical'];

function InPlaceEditor({
  record,
  identityField,
  focusPath,
  hint,
  onChange,
  onError,
}: {
  record: Rec;
  identityField: string;
  focusPath?: string;
  hint?: string;
  onChange: (next: Rec) => void;
  onError: (blocked: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const errors = useRef(new Set<string>());
  const report = useCallback((path: string, bad: boolean) => {
    const has = errors.current.has(path);
    if (bad === has) return;
    if (bad) errors.current.add(path);
    else errors.current.delete(path);
    onError(errors.current.size > 0);
  }, [onError]);
  useEffect(() => {
    const preferred = focusPath
      ? root.current?.querySelector<HTMLElement>(`[data-field="${focusPath}"] input, [data-field="${focusPath}"] textarea, [data-field="${focusPath}"] select`)
      : null;
    const field = preferred ?? root.current?.querySelector<HTMLElement>('input:not([readonly]), textarea:not([readonly]), select');
    field?.focus();
    if (focusPath && (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) field.select();
  }, [focusPath]);
  return (
    <div className="soe-inplace" ref={root}>
      {hint ? <p className="soe-clone-note">{hint}</p> : null}
      {orderedKeys(record).map((key) => (
        <div key={key} data-field={key}>
          <ValueField
            path={key}
            label={labelForKey(key)}
            value={record[key]}
            readOnly={key === identityField}
            depth={0}
            onChange={(value) => onChange({ ...record, [key]: value })}
            onError={report}
          />
        </div>
      ))}
    </div>
  );
}

function ValueField({
  path,
  label,
  value,
  readOnly,
  depth,
  onChange,
  onError,
}: {
  path: string;
  label: string;
  value: unknown;
  readOnly: boolean;
  depth: number;
  onChange: (value: unknown) => void;
  onError: (path: string, bad: boolean) => void;
}) {
  if (readOnly || (fieldKey(path) === 'id' && depth === 0 && readOnly)) {
    return (
      <label className="soe-field">
        {label}
        <input value={value == null ? '' : String(value)} readOnly aria-label={label} />
      </label>
    );
  }
  if (typeof value === 'boolean') {
    return (
      <label className="soe-field soe-check">
        <input type="checkbox" checked={value} aria-label={label} onChange={(event) => onChange(event.target.checked)} />
        <span>{label}</span>
      </label>
    );
  }
  if (typeof value === 'number') return <NumberField label={label} value={value} onChange={onChange} />;
  if (typeof value === 'string' || value == null) {
    const current = typeof value === 'string' ? value : '';
    const title = depth === 0 && TITLE_KEYS.has(fieldKey(path));
    if (fieldKey(path) === 'role') {
      return (
        <label className="soe-field">
          {label}
          <select aria-label={label} value={current} onChange={(event) => onChange(event.target.value)}>
            {!ROLE_LABELS.includes(current) && current ? <option value={current}>{current}</option> : null}
            {ROLE_LABELS.map((role) => <option key={role} value={role}>{role}</option>)}
            <option value="">Other</option>
          </select>
        </label>
      );
    }
    return (
      <label className={`soe-field${title ? ' is-title' : ''}`}>
        {label}
        {isLong(path, current) ? (
          <textarea aria-label={label} value={current} onChange={(event) => onChange(event.target.value)} />
        ) : (
          <input aria-label={label} value={current} onChange={(event) => onChange(event.target.value)} />
        )}
      </label>
    );
  }
  if (Array.isArray(value)) {
    return <ArrayField path={path} label={label} items={value} depth={depth} onChange={onChange} onError={onError} />;
  }
  if (isRecord(value) && depth < 3 && Object.keys(value).length > 0) {
    return (
      <fieldset className="soe-nested">
        <legend>{label}</legend>
        {Object.keys(value).map((key) => (
          <ValueField
            key={key}
            path={`${path}.${key}`}
            label={labelForKey(key)}
            value={value[key]}
            readOnly={false}
            depth={depth + 1}
            onChange={(next) => onChange({ ...value, [key]: next })}
            onError={onError}
          />
        ))}
      </fieldset>
    );
  }
  return <JsonField path={path} label={label} value={value} onChange={onChange} onError={onError} />;
}

function ArrayField({
  path,
  label,
  items,
  depth,
  onChange,
  onError,
}: {
  path: string;
  label: string;
  items: unknown[];
  depth: number;
  onChange: (value: unknown) => void;
  onError: (path: string, bad: boolean) => void;
}) {
  const kind = arrayKind(items, path);
  if (kind === 'json' || depth >= 3) return <JsonField path={path} label={label} value={items} onChange={onChange} onError={onError} />;
  const name = singular(label);
  return (
    <fieldset className="soe-nested">
      <legend>{label}</legend>
      {items.map((item, index) => kind === 'record' && isRecord(item) ? (
        <div className="soe-item" key={`${path}-${index}`}>
          <div className="soe-field-head">
            <span>{name} {index + 1}</span>
            <button type="button" className="soe-mini" data-tip="Remove" aria-label={`Remove ${name} ${index + 1}`} onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}>
              <Trash2 size={14} aria-hidden />
            </button>
          </div>
          {Object.keys(item).map((key) => (
            <ValueField
              key={key}
              path={`${path}.${index}.${key}`}
              label={labelForKey(key)}
              value={item[key]}
              readOnly={false}
              depth={depth + 1}
              onChange={(next) => {
                const copy = items.slice();
                copy[index] = { ...item, [key]: next };
                onChange(copy);
              }}
              onError={onError}
            />
          ))}
        </div>
      ) : (
        <div className="soe-field-row" key={`${path}-${index}`}>
          {kind === 'number' ? (
            <NumberField label={`${label} ${index + 1}`} value={typeof item === 'number' ? item : 0} onChange={(next) => {
              const copy = items.slice();
              copy[index] = next;
              onChange(copy);
            }} />
          ) : (
            <input aria-label={`${label} ${index + 1}`} value={typeof item === 'string' ? item : ''} onChange={(event) => {
              const copy = items.slice();
              copy[index] = event.target.value;
              onChange(copy);
            }} />
          )}
          <button type="button" className="soe-mini" data-tip="Remove" aria-label={`Remove ${name} ${index + 1}`} onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}>
            <Trash2 size={14} aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" className="soe-add" onClick={() => onChange([...items, blankItem(path, items)])}>
        <Plus size={14} aria-hidden /> Add {name.toLowerCase()}
      </button>
    </fieldset>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [raw, setRaw] = useState(String(value));
  return (
    <label className="soe-field">
      {label}
      <input
        aria-label={label}
        inputMode="decimal"
        value={raw}
        onChange={(event) => {
          const next = event.target.value;
          setRaw(next);
          const parsed = Number(next);
          if (next.trim() && Number.isFinite(parsed)) onChange(parsed);
        }}
      />
    </label>
  );
}

function JsonField({
  path,
  label,
  value,
  onChange,
  onError,
}: {
  path: string;
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
  onError: (path: string, bad: boolean) => void;
}) {
  const [raw, setRaw] = useState(() => JSON.stringify(value, null, 2));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    onError(path, bad);
    return () => onError(path, false);
  }, [bad, onError, path]);
  return (
    <label className="soe-field">
      {label}
      <textarea className="soe-json" spellCheck={false} aria-label={label} value={raw} onChange={(event) => {
        const next = event.target.value;
        setRaw(next);
        try {
          onChange(JSON.parse(next) as unknown);
          setBad(false);
        } catch {
          setBad(true);
        }
      }} />
      {bad ? <span className="soe-json-error">This JSON is not valid yet.</span> : null}
    </label>
  );
}

function orderedKeys(record: Rec): string[] {
  const rank = (key: string) => {
    if (TITLE_KEYS.has(key)) return 0;
    if (key === 'subtitle' || key === 'role') return 1;
    if (/description|definition|summary/.test(key)) return 2;
    if (key === 'id') return 40;
    return 10;
  };
  return Object.keys(record)
    .map((key, index) => ({ key, index, rank: rank(key) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .map((item) => item.key);
}

function labelForKey(key: string): string {
  const known: Record<string, string> = {
    dateDecimal: 'Year',
    lawName: 'Law name',
    firstMention: 'First mention',
    isFoundational: 'Foundational',
    accessLevel: 'Access level',
    tierScale: 'Tier',
    relatedDocuments: 'Related documents',
    contentBlocks: 'Content blocks',
    microTagline: 'Tagline',
    keywordsAcronym: 'Keyword acronyms',
    clearanceLevel: 'Clearance',
    documentType: 'Document type',
    inherentCosts: 'Inherent costs',
    societalPerception: 'Societal perception',
    keyTraits: 'Key traits',
    keyPhases: 'Key phases',
    subTypes: 'Subtypes',
    keyEvents: 'Key events',
    keyFeatures: 'Key features',
  };
  if (known[key]) return known[key];
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function fieldKey(path: string): string {
  return path.split('.').pop() ?? path;
}

function isLong(path: string, value: string): boolean {
  if (value.length > 72 || value.includes('\n')) return true;
  return /description|definition|summary|quote|significance|etymolog|context|content|notes?$|philosophy|tragedy|motto|implication|crisis|coverage|limitation|perception|costs?$|provision|annotation|origin|doctrine|ritual|narrative|symbolism|impact|focus|division|body|detail/i.test(fieldKey(path));
}

function singular(label: string): string {
  if (label.endsWith('ies')) return `${label.slice(0, -3)}y`;
  if (label.endsWith('s') && !label.endsWith('ss')) return label.slice(0, -1);
  return label;
}

function isRecord(value: unknown): value is Rec {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function arrayKind(items: unknown[], path: string): 'string' | 'number' | 'record' | 'json' {
  if (items.length === 0) return /^(relatedDocuments|contentBlocks|provisions)$/.test(fieldKey(path)) ? 'record' : 'string';
  if (items.every((item) => typeof item === 'string')) return 'string';
  if (items.every((item) => typeof item === 'number')) return 'number';
  if (items.every(isRecord)) return 'record';
  return 'json';
}

function blankItem(path: string, items: unknown[]): unknown {
  const last = items[items.length - 1];
  if (isRecord(last)) return blankLike(last);
  if (typeof last === 'number') return 0;
  if (typeof last === 'string') return '';
  const key = fieldKey(path);
  if (key === 'relatedDocuments') return { type: '', id: '' };
  if (key === 'contentBlocks') return { title: '', content: '' };
  if (key === 'provisions') return { title: '', details: [] };
  return '';
}

function blankLike(sample: Rec): Rec {
  const next: Rec = {};
  for (const [key, value] of Object.entries(sample)) {
    if (typeof value === 'string') next[key] = '';
    else if (typeof value === 'number') next[key] = 0;
    else if (typeof value === 'boolean') next[key] = false;
    else if (Array.isArray(value)) next[key] = [];
    else if (isRecord(value)) next[key] = blankLike(value);
    else next[key] = null;
  }
  return next;
}

function Terms({ text: value }: { text: string }) {
  const hovered = useContext(TermHover);
  const lexicon = useContext(TermLexicon);
  const [open, setOpen] = useState<number | null>(null);
  if (hovered === null || !value) return <>{value}</>;
  const parts = highlightTerms(value, lexicon, hovered);
  return (
    <>
      {parts.map((part, index) => part.kind === 'text' ? <span key={index}>{part.text}</span> : (
        <span
          key={index}
          className="soe-keyword"
          role="link"
          tabIndex={0}
          onMouseEnter={() => setOpen(index)}
          onMouseLeave={() => setOpen(null)}
          onFocus={() => setOpen(index)}
          onBlur={() => setOpen(null)}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            lexicon.openTerm(part.hit.file, part.hit.id);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            lexicon.openTerm(part.hit.file, part.hit.id);
          }}
        >
          {part.text}
          {open === index ? (
            <span className="soe-keyword-card" role="tooltip">
              <span className="soe-keyword-title">
                <strong>{part.hit.term}</strong>
                {part.hit.category ? <em>{part.hit.category.split('/')[0]?.trim()}</em> : null}
              </span>
              <span>{part.hit.definition.length > 150 ? `${part.hit.definition.slice(0, 150)}...` : part.hit.definition}</span>
              <span className="soe-keyword-foot">Click to view full entry</span>
            </span>
          ) : null}
        </span>
      ))}
    </>
  );
}

function HistoryBoard({ records, era }: { records: Rec[]; era: Era }) {
  return (
    <div className="soe-stack">
      {records.map((event, index) => (
        <PreviewCard key={keyOf(event, index)} record={event} className="soe-card">
          <h3>{text(event.title) || 'Untitled'}</h3>
          <div className="soe-meta">
            <span><CalendarDays size={14} aria-hidden /> {when(event, era) || 'Undated'}</span>
            {text(event.location) ? <span><MapPin size={14} aria-hidden /> {text(event.location)}</span> : null}
          </div>
          <Block label="Event Description" value={event.description} />
          <Block label="Historical Significance" value={event.significance} />
          {text(event.quote) ? <blockquote><Terms text={text(event.quote)} /></blockquote> : null}
          <Related value={event.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function TimelineBoard({ records, era }: { records: Rec[]; era: Era }) {
  return (
    <div className="soe-timeline">
      {records.map((event, index) => {
        const tagline = event.microTagline && typeof event.microTagline === 'object'
          ? event.microTagline as { text?: string; source?: string }
          : null;
        return (
          <PreviewCard key={keyOf(event, index)} record={event} className={`soe-card soe-time-card${index % 2 ? ' is-right' : ''}`}>
            <div className="soe-time-dot" aria-hidden />
            <p className="soe-time-when"><CalendarDays size={13} aria-hidden /> {when(event, era) || 'Undated'}</p>
            <h3>{text(event.title) || 'Untitled'}</h3>
            <p><Terms text={text(event.description)} /></p>
            {tagline?.text ? <blockquote>{tagline.text}{tagline.source ? <span className="soe-quote-by">— {tagline.source}</span> : null}</blockquote> : null}
            <div className="soe-pills">
              {text(event.category) ? <CategoryMark name={text(event.category)} /> : null}
              {text(event.importance) ? <span className="soe-pill">{text(event.importance)}</span> : null}
              {text(event.mysteryTag) ? <span className="soe-pill">{text(event.mysteryTag)}</span> : null}
            </div>
          </PreviewCard>
        );
      })}
    </div>
  );
}

function CharacterBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-grid">
      {records.map((character, index) => {
        const role = text(character.role);
        return (
          <PreviewCard key={keyOf(character, index)} record={character} className="soe-card soe-person">
            <div className={`soe-role is-${role || 'other'}`}>
              <h3>{text(character.name) || 'Untitled'}</h3>
              {role ? <p>{role}</p> : null}
            </div>
            <div className="soe-pad">
              <p><Terms text={text(character.description) || text(character.summary)} /></p>
              <div className="soe-pills">
                {asList(character.affiliation).map((item) => <span key={item} className="soe-pill">{item}</span>)}
              </div>
            </div>
          </PreviewCard>
        );
      })}
    </div>
  );
}

function FactionBoard({ records }: { records: Rec[] }) {
  const magocracy = records.some((record) => record.alignment || record.leadership || record.headquarters);
  return (
    <div className={magocracy ? 'soe-stack' : 'soe-grid'}>
      {records.map((entry, index) => (
        <PreviewCard key={keyOf(entry, index)} record={entry} className={`soe-card${magocracy ? '' : ' soe-faction'}`}>
          {text(entry.type) ? <span className="soe-type">{text(entry.type)}</span> : null}
          <div className="soe-faction-head">
            <span className="soe-faction-mark" aria-hidden>{mark(text(entry.icon))}</span>
            <h3>{text(entry.name) || 'Untitled'}</h3>
          </div>
          <p><Terms text={text(entry.description)} /></p>
          <Block label="Alignment" value={entry.alignment} inline />
          <Block label="Leadership" value={entry.leadership} inline />
          <Block label="Headquarters" value={entry.headquarters} inline />
          <Block label="Magic Type" value={entry.magicType} inline />
          <Block label="Philosophy" value={entry.philosophy} quote />
          <Block label="The Burn" value={entry.tragedy} quote />
          <Block label={magocracy ? 'Key Traits' : 'Characteristics'} value={entry.keyTraits ?? entry.characteristics} list />
          {text(entry.motto) ? <blockquote><Terms text={text(entry.motto)} /></blockquote> : null}
          <div className="soe-pills">
            {asList(entry.status).map((item) => <span key={item} className="soe-pill is-status">{item}</span>)}
          </div>
          <Related value={entry.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function GlossaryBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-grid">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <div className="soe-term">
            {text(item.category) ? <CategoryMark name={text(item.category)} /> : null}
            <h3>{text(item.term) || 'Untitled'}</h3>
          </div>
          <p><Terms text={text(item.definition)} /></p>
          <Block label="Etymology" value={item.etymology} />
          <Block label="Contextual Use" value={item.contextualUse} />
          <Block label="Key Traits" value={item.keyTraits} list />
          <Block label="Key Phases" value={item.keyPhases} list />
          <Block label="Sub Types" value={item.subTypes} list />
          <Block label="Key Events" value={item.keyEvents} list />
          <Block label="Key Features" value={item.keyFeatures} list />
          <Block label="Capabilities" value={item.capabilities} list />
          <Block label="Inherent Costs" value={item.inherentCosts} />
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function TechnologyBoard({ records, artifacts }: { records: Rec[]; artifacts: boolean }) {
  const capability = artifacts ? 'Function' : 'Capabilities';
  const status = artifacts ? 'Legality' : 'Status';
  const perception = artifacts ? 'Street Value' : 'Societal Perception';
  const inventor = artifacts ? 'Origin/Manufacture' : 'Inventor/Designer';
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <div className="soe-faction-head">
            <span className="soe-faction-mark" title={text(item.category) || undefined}>{itemIcon(item)}</span>
            <div>
              <h3>{text(item.name) || 'Untitled'}</h3>
              {artifacts ? null : <p className="soe-meta">{[text(item.tierScale), yearOf(item.dateDecimal)].filter(Boolean).join(' · ')}</p>}
            </div>
          </div>
          <p><Terms text={text(item.description)} /></p>
          <Block label={capability} value={item.capabilities} list />
          <Block label={status} value={item.status} />
          <Perception label={perception} value={item.perception ?? item.societalPerception} />
          {text(item.inherentCosts) ? (
            <div className="soe-block">
              <h4 className="is-cost">Inherent Costs</h4>
              <p className="soe-cost"><Terms text={text(item.inherentCosts)} /></p>
            </div>
          ) : null}
          <Block label="Limitations" value={item.limitations} list />
          <Block label={inventor} value={item.inventor} />
          <Related value={item.relatedDocuments} />
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          {artifacts ? <ItemTags item={item} /> : null}
        </PreviewCard>
      ))}
    </div>
  );
}

function Perception({ label, value }: { label: string; value: unknown }) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return <Block label={label} value={value} />;
  const row = value as Rec;
  const positive = text(row.positive);
  const negative = text(row.negative);
  if (!positive && !negative) return <Block label={label} value={value} />;
  return (
    <div className="soe-block">
      <h4>{label}</h4>
      {positive ? <p className="soe-perceive is-up"><ThumbsUp size={14} aria-hidden /> <Terms text={positive} /></p> : null}
      {negative ? <p className="soe-perceive is-down"><ThumbsDown size={14} aria-hidden /> <Terms text={negative} /></p> : null}
    </div>
  );
}

function ItemTags({ item }: { item: Rec }) {
  const tags = [text(item.category), text(item.tierScale), text(item.accessLevel)].filter(Boolean);
  if (!tags.length) return null;
  return (
    <div className="soe-pills">
      {tags.map((name) => {
        const known = categoryMark(name) ?? tagMark(name);
        const Icon = known?.icon;
        return (
          <span key={name} className={`soe-pill soe-meta-tag${known ? ` is-${known.tone}` : ''}`}>
            {Icon ? <Icon size={12} aria-hidden /> : null}
            {name}
          </span>
        );
      })}
    </div>
  );
}

function itemIcon(item: Rec): ReactElement {
  const named = ICONS[text(item.icon).toLowerCase()];
  if (named) {
    const Icon = named;
    return <Icon size={18} aria-hidden />;
  }
  const known = categoryMark(text(item.category));
  if (known) {
    const Icon = known.icon;
    return <Icon size={18} aria-hidden />;
  }
  return mark(text(item.icon), text(item.category));
}

function tagMark(name: string): { icon: LucideIcon; tone: string } | null {
  const folded = name.toLowerCase();
  if (folded.includes('volatile')) return { icon: Flame, tone: 'orange' };
  if (folded.includes('durable')) return { icon: Shield, tone: 'blue' };
  if (folded.includes('relic')) return { icon: Gem, tone: 'amber' };
  if (folded.includes('white') || folded.includes('standard')) return { icon: FlaskConical, tone: 'slate' };
  if (folded.includes('green') || folded.includes('resonant')) return { icon: Sparkles, tone: 'green' };
  if (folded.includes('blue') || folded.includes('radiant')) return { icon: Gem, tone: 'cyan' };
  if (folded === 'open') return { icon: UserCheck, tone: 'green' };
  if (folded === 'licensed') return { icon: Key, tone: 'amber' };
  if (folded === 'restricted' || folded === 'classified') return { icon: Lock, tone: 'red' };
  if (folded.includes('black market')) return { icon: TriangleAlert, tone: 'orange' };
  if (folded === 'forbidden') return { icon: EyeOff, tone: 'red' };
  return null;
}

function PhilosophyBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <h3>{text(item.name) || 'Untitled'}</h3>
          {text(item.category) ? <CategoryMark name={text(item.category)} /> : null}
          <p><Terms text={text(item.description)} /></p>
          <Block label="Proponents" value={item.proponents} list />
          <Block label="Core Tenets" value={item.tenets} list />
          <Block label="Implications" value={item.implications} />
          <Block label="Questions" value={item.questions} list />
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function OntologyBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <h3>{text(item.title) || 'Untitled'}</h3>
          <div className="soe-pills">
            {text(item.category) ? <CategoryMark name={text(item.category)} /> : null}
            {text(item.status) ? <span className="soe-pill">{text(item.status)}</span> : null}
          </div>
          <p><Terms text={text(item.description)} /></p>
          <Block label="Existential Questions" value={item.existentialQuestions} list />
          <Block label="Reality Implications" value={item.realityImplications} />
          <Block label="Perspectives" value={item.perspectives} list />
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function TaxonomyBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-grid">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <h3>{text(item.name) || 'Untitled'}</h3>
          {text(item.type) ? <span className="soe-pill">{text(item.type)}</span> : null}
          <p><Terms text={text(item.description)} /></p>
          <Block label="Origin" value={item.origin} />
          <Block label="Characteristics" value={item.characteristics} list />
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function MythBoard({ records, mythology }: { records: Rec[]; mythology: boolean }) {
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <div className="soe-split">
            <div>
              <h3>{text(item.title) || 'Untitled'}</h3>
              {text(item.summary) ? <p className="soe-kicker"><Terms text={text(item.summary)} /></p> : null}
              <p><Terms text={text(item.description)} /></p>
            </div>
            <div className="soe-pills soe-pills-col">
              {text(item.mythType) ? <span className="soe-pill">{text(item.mythType)}</span> : null}
              {text(item.ontologicalTier) ? <span className="soe-pill">{text(item.ontologicalTier)}</span> : null}
              {text(item.type) ? <span className="soe-pill">{text(item.type)}</span> : null}
              {text(item.symbol) ? <span className="soe-pill">{text(item.symbol)}</span> : null}
            </div>
          </div>
          {mythology ? (
            <>
              <Block label="Origin" value={item.origin} />
              <Block label="Narrative Origins" value={item.narrativeOrigins} />
              <Block label="Cultural Significance" value={item.culturalSignificance} />
              <Block label="Symbolism" value={item.symbolism} pills />
              <Block label="Affiliated Factions" value={item.affiliatedFactions} pills />
              <Block label="Themes" value={item.themes} pills />
              <Block label="Associated Beliefs" value={item.associatedBeliefs} pills />
              <Block label="Factional Interpretations" value={item.factionalInterpretations} list />
            </>
          ) : (
            <>
              <Block label="Associated Entities" value={item.associatedEntities} pills />
              <Block label="Adherents" value={item.adherents} pills />
              <Block label="Rituals" value={item.rituals} list />
              <Block label="Sacred Texts" value={item.sacredTexts} list />
              <Block label="Doctrines" value={item.doctrines} list />
            </>
          )}
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function CultureBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <h3>{text(item.title) || 'Untitled'}</h3>
          <div className="soe-pills">
            {text(item.category) ? <CategoryMark name={text(item.category)} /> : null}
            {text(item.subCategory) ? <span className="soe-pill">{text(item.subCategory)}</span> : null}
            {asList(item.experienceLayer).map((layer) => <span key={layer} className="soe-pill">{layer}</span>)}
          </div>
          <p><Terms text={text(item.description)} /></p>
          <Block label="Cultural Impact" value={item.culturalImpact} />
          <Block label="Origin" value={item.origin} />
          <Block label="Legal Status" value={item.legalStatus} />
          <Block label="Societal Perception" value={item.societalPerception ?? item.perception} />
          {Array.isArray(item.contentBlocks) ? item.contentBlocks.map((block, blockIndex) => {
            const row = block && typeof block === 'object' ? block as Rec : {};
            return <Block key={blockIndex} label={text(row.title) || 'Notes'} value={row.content} list />;
          }) : null}
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function SociologyBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <h3>{text(item.title) || 'Untitled'}</h3>
          {text(item.category) ? <CategoryMark name={text(item.category)} /> : null}
          <p><Terms text={text(item.description)} /></p>
          <Block label="Key Aspects" value={item.aspects} list />
          <Block label="Societal Impact" value={item.impact} />
          <Block label="Factional Relevance" value={item.factionalRelevance} list />
          <Block label="Ethical Questions" value={item.ethicalQuestions} list />
          <Block label="Related Topics" value={item.subtopics} pills />
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function LegislationBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((law, index) => (
        <PreviewCard key={keyOf(law, index)} record={law} className="soe-card">
          <h3>{text(law.lawName) || text(law.title) || 'Untitled'}</h3>
          <div className="soe-pills">
            {text(law.code) ? <span className="soe-pill">{text(law.code)}</span> : null}
            {text(law.status) ? <span className="soe-pill">{text(law.status)}</span> : null}
            {text(law.category) ? <CategoryMark name={text(law.category)} /> : null}
          </div>
          <p><Terms text={text(law.summary) || text(law.description)} /></p>
          <PhilosophicalBasis value={law.philosophicalBasis} />
          <Block label="Proponents" value={law.proponents} list />
          <Block label="Opponents" value={law.opponents} list />
          <Block label="Key Provisions" value={law.provisions} list />
          <Block label="Impact & Legacy" value={law.impact} />
          {text(law.quote) ? <blockquote><Terms text={text(law.quote)} /></blockquote> : null}
          <Related value={law.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function StratumBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card">
          <h3>{text(item.title) || 'Untitled'}</h3>
          <div className="soe-pills">
            {text(item.type) ? <span className="soe-pill">{text(item.type)}</span> : null}
            {text(item.layer) ? <span className="soe-pill">{text(item.layer)}</span> : null}
          </div>
          <p><Terms text={text(item.summary)} /></p>
          <Block label="Function" value={item.function} />
          <Block label="Origin" value={item.origin} />
          <Block label="Integrations" value={item.integrations} list />
          <Block label="Accessibility" value={item.accessibility} />
          <Block label="Governance" value={item.governance} />
          <Block label="Factions" value={item.factionalUsage} list />
          <Block label="Known Anomalies" value={item.knownAnomalies} list />
          {text(item.quote) ? <blockquote><Terms text={text(item.quote)} /></blockquote> : null}
          <Related value={item.relatedDocuments} />
        </PreviewCard>
      ))}
    </div>
  );
}

function DocumentBoard({ records }: { records: Rec[] }) {
  const { slug } = useContext(PreviewLinks);
  const notes = slug === 'octavian-archives' ? "Annotator's Notes (Lyra)" : 'Notes';
  return (
    <div className="soe-stack">
      {records.map((item, index) => {
        const provisions = provisionBlocks(item.provisions);
        const annotation = item.annotation && typeof item.annotation === 'object' ? item.annotation as Rec : null;
        const sideGroup = categoryGroup(item);
        const sideSub = categorySubgroup(item);
        return (
          <PreviewCard key={keyOf(item, index)} record={item} className="soe-card soe-doc">
            <div className="soe-doc-top">
              <div>
                <h3>{text(item.title) || 'Untitled'}</h3>
                {text(item.summary) || text(item.description) ? <p><Terms text={text(item.summary) || text(item.description)} /></p> : null}
                <div className="soe-pills">
                  {text(item.classification) ? <span className="soe-pill"><Shield size={12} aria-hidden />{text(item.classification)}</span> : null}
                  {text(item.status) ? <span className="soe-pill"><Info size={12} aria-hidden />{text(item.status)}</span> : null}
                  {text(item.clearanceLevel) ? <span className="soe-pill"><Tag size={12} aria-hidden />{text(item.clearanceLevel)}</span> : null}
                  {text(item.documentType) ? <span className="soe-pill is-type"><FileText size={12} aria-hidden />{text(item.documentType)}</span> : null}
                </div>
              </div>
              {sideGroup || sideSub ? (
                <div className="soe-doc-side">
                  {sideGroup ? <span className="soe-pill"><Filter size={12} aria-hidden />{sideGroup}</span> : null}
                  {sideSub ? <span className="soe-pill"><Gem size={12} aria-hidden />{sideSub}</span> : null}
                </div>
              ) : null}
            </div>
            <div className="soe-doc-body">
              {text(item.date) ? <p className="soe-doc-line"><Calendar size={14} aria-hidden /> {text(item.date)}</p> : null}
              {text(item.origin) ? <p className="soe-doc-line"><Users size={14} aria-hidden /> {text(item.origin)}</p> : null}
              {provisions.length > 0 ? (
                <div className="soe-block">
                  <h4>Key Provisions</h4>
                  {provisions.map((provision) => (
                    <div key={provision.title} className="soe-provision">
                      <h5><Terms text={provision.title} /></h5>
                      <ul>{provision.details.map((detail, detailIndex) => <li key={detailIndex}><Terms text={detail} /></li>)}</ul>
                    </div>
                  ))}
                </div>
              ) : null}
              {asList(item.notes).length > 0 ? <Block label={notes} value={item.notes} list /> : null}
              <Related value={item.relatedDocuments} />
              {annotation && text(annotation.content) ? (
                <blockquote>
                  <Terms text={text(annotation.content)} />
                  {text(annotation.attribution) ? <span className="soe-quote-by">— <Terms text={text(annotation.attribution)} /></span> : null}
                </blockquote>
              ) : null}
            </div>
          </PreviewCard>
        );
      })}
    </div>
  );
}

function SagaBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((book, index) => (
        <PreviewCard key={keyOf(book, index)} record={book} className="soe-card soe-saga">
          <div className="soe-saga-title">
            <span>{text(book.number) ? `Book ${text(book.number)}` : text(book.series)}</span>
            {text(book.status) ? <span className="soe-pill">{text(book.status)}</span> : null}
            <h3>{text(book.title) || 'Untitled'}</h3>
          </div>
          <div>
            {text(book.subtitle) ? <h3>{text(book.subtitle)}</h3> : null}
            <p><Terms text={text(book.description)} /></p>
            <div className="soe-pair">
              <Block label="The Central Crisis" value={book.centralCrisis} />
              <Block label="Societal Divisions" value={book.societalDivisions} />
              <Block label="Content Focus" value={book.contentFocus} />
              <Block label="Coverage" value={book.coverage} />
            </div>
            <p><Terms text={text(book.politicalContext)} /></p>
            <div className="soe-pills">
              {asList(book.tags).map((tag) => <span key={tag} className="soe-pill">{tag}</span>)}
            </div>
          </div>
        </PreviewCard>
      ))}
    </div>
  );
}

function CategoryBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((group, index) => (
        <PreviewCard key={keyOf(group, index)} record={group} className="soe-card">
          <h3>{text(group.group) || 'Untitled group'}</h3>
          <div className="soe-pills">
            {asList(group.subgroups).map((item) => <span key={item} className="soe-pill">{item}</span>)}
          </div>
        </PreviewCard>
      ))}
    </div>
  );
}

function SummaryBoard({ records }: { records: Rec[] }) {
  return (
    <div className="soe-stack">
      {records.map((item, index) => (
        <PreviewCard key={keyOf(item, index)} record={item} className="soe-card soe-summary">
          <div>
            {text(item.type) ? <span className="soe-pill">{text(item.type)}</span> : null}
            <h3>{text(item.title) || text(item.name) || text(item.term) || text(item.id) || 'Untitled'}</h3>
          </div>
          <p><Terms text={text(item.summary) || text(item.description) || text(item.definition)} /></p>
        </PreviewCard>
      ))}
    </div>
  );
}

function TechMap({ records, onOpen }: { records: Rec[]; onOpen: (id: string) => void }) {
  const graph = useMemo(() => buildGraph(records), [records]);
  const [selected, setSelected] = useState(graph.initial);
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const next = { width: Math.floor(frame.clientWidth), height: Math.floor(frame.clientHeight) };
      setBounds((current) => current.width === next.width && current.height === next.height ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  const view = useMemo(() => layoutGraph(graph, selected, bounds), [bounds, graph, selected]);
  const current = graph.byId.get(selected);
  useEffect(() => {
    const scroll = scrollRef.current;
    const node = scroll?.querySelector<HTMLElement>('.soe-node.is-selected');
    if (!scroll || !node) return;
    scroll.scrollTo({
      left: Math.max(0, node.offsetLeft - (scroll.clientWidth - node.offsetWidth) / 2),
      top: Math.max(0, node.offsetTop - (scroll.clientHeight - node.offsetHeight) / 2),
    });
  }, [selected, view.width, view.height]);
  return (
    <div className="soe-map">
      <div className="soe-map-legend">
        <span className="is-pre">Precursors</span>
        <span className="is-sel">Selected</span>
        <span className="is-der">Derivatives</span>
      </div>
      <div className="soe-map-stage" ref={frameRef}>
        <div className="soe-map-scroll" ref={scrollRef}>
        {bounds.width > 0 ? (
          <div className="soe-map-canvas" style={{ width: view.width, height: view.height }}>
            <svg className="soe-map-lines" viewBox={`0 0 ${view.width} ${view.height}`} aria-hidden>
              {view.edges.map((edge) => (
                <line key={edge.id} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} className={edge.kind} />
              ))}
            </svg>
            {view.nodes.map((node) => (
              <button
                key={node.id}
                type="button"
                className={`soe-node is-${node.role}`}
                style={{ left: node.x, top: node.y }}
                onClick={() => {
                  if (node.role === 'selected') onOpen(node.id);
                  else setSelected(node.id);
                }}
              >
                <span className="soe-node-icon" aria-hidden>{mark(text(node.record.icon), text(node.record.category))}</span>
                <strong>{text(node.record.name) || node.id}</strong>
                <em>{clip(text(node.record.description), 90)}</em>
                <small>{yearOf(node.record.dateDecimal)}</small>
              </button>
            ))}
          </div>
        ) : null}
        </div>
      </div>
      <p className="soe-map-note">
        Click a precursor or derivative to recenter the local graph.
        {current ? ` The center entry is ${text(current.name) || selected}.` : ''}
        {' '}Click the center entry to open its technology card.
      </p>
    </div>
  );
}

function Block({
  label,
  value,
  list = false,
  pills = false,
  inline = false,
  quote = false,
}: {
  label: string;
  value: unknown;
  list?: boolean;
  pills?: boolean;
  inline?: boolean;
  quote?: boolean;
}) {
  const items = asList(value);
  if (items.length === 0) return null;
  const body = items.join('\n');
  if (inline) {
    return <p className="soe-inline"><span>{label}</span> {quote ? <em>&ldquo;<Terms text={body} />&rdquo;</em> : <Terms text={body} />}</p>;
  }
  return (
    <div className="soe-block">
      <h4>{label}</h4>
      {pills ? (
        <div className="soe-pills">{items.map((item, index) => <span key={`${item}:${index}`} className="soe-pill">{item}</span>)}</div>
      ) : list || items.length > 1 ? (
        <ul>{items.map((item, index) => <li key={`${item}:${index}`}><Terms text={item} /></li>)}</ul>
      ) : (
        <p><Terms text={items[0] ?? ''} /></p>
      )}
    </div>
  );
}

/** Legislation stores philosophicalBasis as display names; resolve against philosophy.en.json like TCL. */
function PhilosophicalBasis({ value }: { value: unknown }) {
  const { catalog, onOpen } = useContext(PreviewLinks);
  const names = asList(value);
  if (names.length === 0) return null;
  const rows = catalog.get('philosophy.en.json') ?? [];
  const byName = new Map(rows.map((record) => [text(record.name).toLowerCase(), record]));
  return (
    <div className="soe-block">
      <h4>Philosophical Basis</h4>
      <ul className="soe-basis-list">
        {names.map((name, index) => {
          const hit = byName.get(name.toLowerCase());
          const id = hit ? text(hit.id) : '';
          const snippet = hit ? recordSnippet(hit) : '';
          if (hit && id) {
            return (
              <li key={`${name}:${index}`}>
                <span className="soe-rel is-philosophy">
                  <a
                    href={`#soe-card-${id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      onOpen('philosophy.en.json', id);
                    }}
                  >
                    {linkIcon('philosophy')}
                    {name}
                  </a>
                  {snippet ? (
                    <span className="soe-rel-card" role="tooltip">
                      <span className="soe-rel-title">
                        <strong>{name}</strong>
                        <em>{linkIcon('philosophy')}Philosophy</em>
                      </span>
                      <span>{snippet}</span>
                    </span>
                  ) : null}
                </span>
              </li>
            );
          }
          return <li key={`${name}:${index}`}><Terms text={name} /></li>;
        })}
      </ul>
    </div>
  );
}

function Related({ value }: { value: unknown }) {
  const { catalog, onOpen } = useContext(PreviewLinks);
  if (!Array.isArray(value) || value.length === 0) return null;
  const links = value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { type?: unknown; id?: unknown };
    const type = text(row.type);
    const id = text(row.id);
    if (!type && !id) return [];
    const hit = lookup(catalog, type, id);
    return [{
      type,
      id,
      file: hit?.file ?? '',
      title: hit ? recordTitle(hit.record) : id,
      snippet: hit ? recordSnippet(hit.record) : '',
    }];
  });
  if (links.length === 0) return null;
  return (
    <div className="soe-block">
      <h4><FileText size={14} aria-hidden /> Related Documents</h4>
      <div className="soe-pills">
        {links.map((link) => (
          <span key={`${link.type}:${link.id}`} className={`soe-rel is-${linkKind(link.type)}`}>
            <a
              href={`#soe-card-${link.id}`}
              onClick={(event) => {
                event.preventDefault();
                if (link.file) onOpen(link.file, link.id);
              }}
            >
              {linkIcon(link.type)}
              {link.title || link.id}
            </a>
            {link.snippet ? (
              <span className="soe-rel-card" role="tooltip">
                <span className="soe-rel-title">
                  <strong>{link.title}</strong>
                  <em>{linkIcon(link.type)}{labelFor(link.type)}</em>
                </span>
                <span>{link.snippet}</span>
              </span>
            ) : null}
          </span>
        ))}
      </div>
    </div>
  );
}

function provisionBlocks(value: unknown): Array<{ title: string; details: string[] }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item === 'string' && item.trim()) return [{ title: item.trim(), details: [] }];
    if (!item || typeof item !== 'object') return [];
    const row = item as Rec;
    const title = text(row.title) || text(row.name);
    const details = asList(row.details ?? row.content);
    return title || details.length ? [{ title: title || 'Provision', details }] : [];
  });
}

function categoryGroup(record: Rec): string {
  const category = record.category;
  if (category && typeof category === 'object') return text((category as Rec).group);
  return text(category);
}

function categorySubgroup(record: Rec): string {
  const category = record.category;
  if (category && typeof category === 'object') return text((category as Rec).subgroup ?? (category as Rec).subCategory);
  return '';
}

function chipTone(name: string, index: number): string {
  const known: Record<string, string> = {
    Governance: 'gov',
    'Substrate Policy': 'policy',
    'Treaties & Accords': 'treaty',
    'Scientific Directives': 'science',
    'AI Oversight': 'ai',
    'Declassified Archives': 'declass',
    'Civil Systems': 'civil',
    Economy: 'economy',
    Technology: 'science',
    History: 'treaty',
  };
  return known[name] ?? ['gov', 'policy', 'treaty', 'science', 'ai', 'declass', 'civil', 'economy'][index % 8]!;
}

function categoryGroups(records: Rec[], categories: Rec[]): string[] {
  const named = categories.map((row) => text(row.group)).filter(Boolean);
  if (named.length) return [...new Set(named)];
  return [...new Set(records.map(categoryGroup).filter(Boolean))];
}

function lookup(catalog: Catalog, type: string, id: string): { file: string; record: Rec } | null {
  const names = TYPE_FILES[type] ?? (type ? [`${type}.en.json`] : []);
  for (const name of names) {
    const found = catalog.get(name)?.find((record) => text(record.id) === id);
    if (found) return { file: name, record: found };
  }
  for (const [name, rows] of catalog) {
    const found = rows.find((record) => text(record.id) === id);
    if (found) return { file: name, record: found };
  }
  return null;
}

function recordTitle(record: Rec): string {
  return text(record.title) || text(record.name) || text(record.term) || text(record.lawName) || text(record.id);
}

function recordSnippet(record: Rec): string {
  return text(record.summary) || text(record.description) || text(record.definition) || text(record.significance);
}

function labelFor(type: string): string {
  if (!type) return 'Record';
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function linkKind(type: string): string {
  if (type === 'document' || type === 'archives' || type === 'documents') return 'archive';
  if (type === 'technology' || type === 'artifacts') return 'artifact';
  if (type === 'factions' || type === 'magocracy') return 'faction';
  if (type === 'characters') return 'character';
  if (type === 'glossary') return 'glossary';
  if (type === 'metaphysics') return 'metaphysics';
  if (type === 'philosophy') return 'philosophy';
  if (type === 'history') return 'history';
  if (type === 'mythology') return 'mythology';
  if (type === 'ontology' || type === 'taxonomy') return 'ontology';
  if (type === 'timeline') return 'timeline';
  return 'record';
}

function linkIcon(type: string): ReactElement {
  const kind = linkKind(type);
  const Icon = kind === 'artifact' ? Sparkles
    : kind === 'faction' ? Flag
    : kind === 'character' ? Users
    : kind === 'glossary' ? BookOpen
    : kind === 'metaphysics' || kind === 'philosophy' ? Brain
    : kind === 'ontology' ? Atom
    : kind === 'timeline' || kind === 'history' ? Calendar
    : FileText;
  return <Icon size={12} aria-hidden />;
}

const TYPE_FILES: Record<string, string[]> = {
  document: ['archives.en.json', 'documents.en.json'],
  documents: ['documents.en.json', 'archives.en.json'],
  archives: ['archives.en.json', 'documents.en.json'],
  technology: ['technology.en.json', 'artifacts.en.json'],
  artifacts: ['artifacts.en.json', 'technology.en.json'],
  ontology: ['ontology.en.json', 'taxonomy.en.json'],
  taxonomy: ['taxonomy.en.json', 'ontology.en.json'],
  factions: ['factions.en.json', 'magocracy.en.json'],
  magocracy: ['magocracy.en.json', 'factions.en.json'],
  characters: ['characters.en.json'],
  glossary: ['glossary.en.json'],
  metaphysics: ['metaphysics.en.json'],
  history: ['history.en.json'],
  mythology: ['mythology.en.json'],
  timeline: ['timeline.en.json'],
  culture: ['culture.en.json'],
  philosophy: ['philosophy.en.json'],
  legislation: ['legislation.en.json'],
  religion: ['religion.en.json'],
  sociology: ['sociology.en.json'],
  stratum: ['stratum.en.json'],
};

function buildGraph(records: Rec[]) {
  const byId = new Map<string, Rec>();
  const derivatives = new Map<string, string[]>();
  for (const record of records) {
    const id = text(record.id);
    if (!id) continue;
    byId.set(id, record);
    derivatives.set(id, []);
  }
  for (const record of records) {
    const id = text(record.id);
    if (!id || !Array.isArray(record.precursors)) continue;
    for (const precursor of record.precursors) {
      const source = text(precursor);
      if (!source || !derivatives.has(source)) continue;
      derivatives.get(source)!.push(id);
    }
  }
  const preferred = byId.get('n-cycle-nanofab');
  const ranked = [...byId.keys()].sort((left, right) => connections(right, byId, derivatives) - connections(left, byId, derivatives));
  return { byId, derivatives, initial: preferred ? 'n-cycle-nanofab' : ranked[0] ?? '' };
}

function connections(id: string, byId: Map<string, Rec>, derivatives: Map<string, string[]>): number {
  const record = byId.get(id);
  const precursors = Array.isArray(record?.precursors) ? record.precursors.length : 0;
  return precursors + (derivatives.get(id)?.length ?? 0);
}

function layoutGraph(graph: ReturnType<typeof buildGraph>, selected: string, bounds: { width: number; height: number }, reserve = true) {
  const record = graph.byId.get(selected);
  const precursors = uniqueIds((Array.isArray(record?.precursors) ? record.precursors : []).map(text).filter((id) => graph.byId.has(id)));
  const derived = uniqueIds((graph.derivatives.get(selected) ?? []).filter((id) => graph.byId.has(id)));
  const cardW = 240;
  const cardH = 148;
  const minGapX = 32;
  const minGapY = 48;
  const maxGapX = 200;
  const maxGapY = 128;
  const pad = 24;
  const viewW = Math.max(bounds.width, cardW + pad * 2);
  const viewH = Math.max(bounds.height, 1);
  const columnsFor = (count: number) => {
    if (count <= 1) return Math.max(count, 1);
    const fit = Math.floor((viewW - pad * 2 + minGapX) / (cardW + minGapX));
    return Math.max(1, Math.min(count, fit));
  };
  const preCols = columnsFor(precursors.length);
  const derCols = columnsFor(derived.length);
  const preRows = precursors.length ? Math.ceil(precursors.length / preCols) : 0;
  const derRows = derived.length ? Math.ceil(derived.length / derCols) : 0;
  const totalRows = preRows + (record ? 1 : 0) + derRows;
  const rowGaps = Math.max(0, totalRows - 1);
  const cardStack = totalRows * cardH;
  const room = viewH - pad * 2 - cardStack;
  const preferredGap = rowGaps === 0 ? 0 : Math.min(maxGapY, Math.max(minGapY, room / rowGaps));
  const fitsPreferred = cardStack + rowGaps * preferredGap + pad * 2 <= viewH;
  const gapY = fitsPreferred || rowGaps === 0 ? preferredGap : Math.max(16, room / rowGaps);
  const stack = cardStack + rowGaps * gapY;
  const contentH = stack + pad * 2;
  const canvasH = contentH > viewH + 1 ? Math.ceil(contentH) : viewH;
  let cursor = (canvasH - stack) / 2;
  const placed: Array<{ id: string; role: 'precursor' | 'selected' | 'derivative'; record: Rec; x: number; y: number }> = [];
  const placeBand = (ids: string[], cols: number, role: 'precursor' | 'derivative') => {
    if (ids.length === 0) return;
    const rows = Math.ceil(ids.length / cols);
    for (let row = 0; row < rows; row += 1) {
      const slice = ids.slice(row * cols, row * cols + cols);
      const gapX = slice.length <= 1 ? 0 : Math.min(maxGapX, Math.max(minGapX, (viewW - pad * 2 - slice.length * cardW) / (slice.length - 1)));
      const rowW = slice.length * cardW + (slice.length - 1) * gapX;
      const x0 = Math.max(pad, (viewW - rowW) / 2);
      slice.forEach((id, col) => {
        placed.push({
          id,
          role,
          record: graph.byId.get(id)!,
          x: x0 + col * (cardW + gapX),
          y: cursor,
        });
      });
      cursor += cardH + gapY;
    }
  };
  placeBand(precursors, preCols, 'precursor');
  if (record) {
    placed.push({ id: selected, role: 'selected', record, x: (viewW - cardW) / 2, y: cursor });
    cursor += cardH + gapY;
  }
  placeBand(derived, derCols, 'derivative');
  const centerNode = placed.find((node) => node.role === 'selected');
  const edges = centerNode ? placed.filter((node) => node.role !== 'selected').map((node) => ({
    id: `${node.role}-${node.id}`,
    kind: node.role === 'precursor' ? 'is-pre' : 'is-der',
    x1: node.role === 'precursor' ? node.x + cardW / 2 : centerNode.x + cardW / 2,
    y1: node.role === 'precursor' ? node.y + cardH : centerNode.y + cardH,
    x2: node.role === 'precursor' ? centerNode.x + cardW / 2 : node.x + cardW / 2,
    y2: node.role === 'precursor' ? centerNode.y : node.y,
  })) : [];
  const contentW = Math.max(0, ...placed.map((node) => node.x + cardW + pad));
  const width = contentW > viewW + 1 ? Math.ceil(contentW) : viewW;
  if (reserve && canvasH > viewH + 1 && bounds.width > 20) {
    return layoutGraph(graph, selected, { width: bounds.width - 20, height: bounds.height }, false);
  }
  return { nodes: placed, edges, width, height: canvasH };
}

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

function SectionFinder({
  stem,
  records,
  categories,
  seek,
  chip,
  access,
  onSeek,
  onChip,
  onAccess,
}: {
  stem: string;
  records: Rec[];
  categories: Rec[];
  seek: string;
  chip: string;
  access: string;
  onSeek: (value: string) => void;
  onChip: (value: string) => void;
  onAccess: (value: string) => void;
}) {
  const chips = filterChips(stem, records, categories);
  const accessChips = hasAccessFilter(stem) ? ACCESS_FILTERS : [];
  return (
    <div className="soe-find">
      <label className="soe-find-search">
        <Search size={16} aria-hidden />
        <input
          type="search"
          value={seek}
          placeholder={searchPlaceholder(stem)}
          aria-label={searchPlaceholder(stem)}
          onChange={(event) => onSeek(event.target.value)}
        />
        {seek ? (
          <button type="button" aria-label="Clear search" onClick={() => onSeek('')}>
            <X size={14} aria-hidden />
          </button>
        ) : null}
      </label>
      {chips.length > 0 || accessChips.length > 0 ? (
        <div className="soe-filter-rows">
          {chips.length > 0 ? <FilterBar label="Section filters" chips={chips} selected={chip} onSelect={onChip} /> : null}
          {accessChips.length > 0 ? <FilterBar label="Access filters" chips={accessChips} selected={access} onSelect={onAccess} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function FilterBar({ label, chips, selected, onSelect }: { label: string; chips: FilterChip[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="soe-filters" role="toolbar" aria-label={label}>
      {chips.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`tone-${item.tone}${selected === item.id ? ' is-on' : ''}`}
          aria-pressed={selected === item.id}
          onClick={() => onSelect(item.id)}
        >
          {item.icon ? <item.icon size={12} aria-hidden /> : null}
          {item.label}
        </button>
      ))}
    </div>
  );
}

function searchPlaceholder(stem: string): string {
  const named: Record<string, string> = {
    characters: 'Search characters...',
    factions: 'Search factions...',
    magocracy: 'Search factions and spires...',
    glossary: 'Search glossary terms...',
    metaphysics: 'Search metaphysical concepts...',
    artifacts: 'Search artifacts and items...',
    technology: 'Search technologies...',
    taxonomy: 'Search taxonomy entries...',
    ontology: 'Search ontological topics...',
    mythology: 'Search myths and legends...',
    religion: 'Search denominations and belief systems...',
    history: 'Search history...',
    timeline: 'Search timeline events...',
    archives: 'Search the Archive... (min 3 characters)',
    documents: 'Search documents... (min 3 characters)',
    html: 'Search documents... (min 3 characters)',
    pdf: 'Search documents... (min 3 characters)',
    philosophy: 'Search philosophies...',
    culture: 'Search cultural elements and practices...',
    sociology: 'Search sociological topics...',
    legislation: 'Search legislation...',
    stratum: 'Search stratum layers...',
    saga: 'Search books...',
  };
  return named[stem] ?? `Search ${stem.replace(/-/g, ' ')}...`;
}

function seekCounts(stem: string, seek: string): boolean {
  const value = seek.trim();
  if (!value) return false;
  if (stem === 'archives' || stem === 'documents' || stem === 'html' || stem === 'pdf') return value.length >= 3;
  return true;
}

type FilterChip = { id: string; label: string; tone: string; icon?: LucideIcon };

const ACCESS_FILTERS: FilterChip[] = [
  { id: 'all', label: 'All Access', tone: 'all', icon: Blocks },
  { id: 'Open', label: 'Open', tone: 'green', icon: UserCheck },
  { id: 'Licensed', label: 'Licensed', tone: 'blue', icon: Key },
  { id: 'Restricted', label: 'Restricted', tone: 'amber', icon: Lock },
  { id: 'Classified', label: 'Classified', tone: 'orange', icon: Shield },
  { id: 'Black Market', label: 'Black Market', tone: 'purple', icon: BadgeAlert },
  { id: 'Forbidden', label: 'Forbidden', tone: 'red', icon: EyeOff },
];

function hasAccessFilter(stem: string): boolean {
  return stem === 'artifacts' || stem === 'technology';
}

function filterChips(stem: string, records: Rec[], categories: Rec[]): FilterChip[] {
  if (stem === 'characters') {
    return [
      { id: 'all', label: 'All Roles', tone: 'all', icon: User },
      { id: 'protagonist', label: 'Protagonists', tone: 'protagonist', icon: Shield },
      { id: 'antagonist', label: 'Antagonists', tone: 'antagonist', icon: Skull },
      { id: 'supporting', label: 'Supporting Cast', tone: 'supporting', icon: Users },
      { id: 'historical', label: 'Historical Figures', tone: 'historical', icon: Landmark },
    ];
  }
  const field = FILTER_FIELD[stem];
  if (!field) return [];
  const values = field === 'category' && (stem === 'archives' || stem === 'documents' || stem === 'html' || stem === 'pdf')
    ? categoryGroups(records, categories)
    : distinctValues(records, field);
  if (values.length < 2 && !(stem === 'archives' || stem === 'documents')) return [];
  if (values.length === 0) return [];
  const all = stem === 'glossary' || stem === 'metaphysics' ? 'All' : field === 'mythType' || field === 'type' ? 'All Types' : 'All Categories';
  const sorted = [...values].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }));
  return [
    { id: 'all', label: all, tone: 'all', icon: Filter },
    ...sorted.map((value, index) => {
      const known = categoryMark(value);
      return { id: value, label: value, tone: known?.tone ?? chipTone(value, index), icon: known?.icon };
    }),
  ];
}

function CategoryMark({ name }: { name: string }) {
  const known = categoryMark(name);
  if (!known) return <span className="soe-pill">{name}</span>;
  const Icon = known.icon;
  return (
    <span className={`soe-cat is-${known.tone}`} title={name} aria-label={name}>
      <Icon size={16} aria-hidden />
    </span>
  );
}

function categoryMark(name: string): { icon: LucideIcon; tone: string } | null {
  return CATEGORY_MARKS[name] ?? null;
}

function chipValue(stem: string, record: Rec): string {
  if (stem === 'characters') return text(record.role);
  if (stem === 'archives' || stem === 'documents' || stem === 'html' || stem === 'pdf') return categoryGroup(record);
  const field = FILTER_FIELD[stem];
  if (!field) return '';
  const value = record[field];
  if (value && typeof value === 'object') return text((value as Rec).group) || text((value as Rec).name);
  return text(value);
}

function distinctValues(records: Rec[], field: string): string[] {
  return [...new Set(records.map((record) => {
    const value = record[field];
    if (value && typeof value === 'object') return text((value as Rec).group) || text((value as Rec).name);
    return text(value);
  }).filter(Boolean))];
}

const CATEGORY_MARKS: Record<string, { icon: LucideIcon; tone: string }> = {
  'Concept / Principle': { icon: Lightbulb, tone: 'purple' },
  'Operational Mode': { icon: Zap, tone: 'amber' },
  Technique: { icon: Settings, tone: 'cyan' },
  Ritual: { icon: Star, tone: 'pink' },
  'Forbidden Art': { icon: TriangleAlert, tone: 'red' },
  Artifacts: { icon: Sparkles, tone: 'amber' },
  'Culture / Slang': { icon: MessageCircle, tone: 'pink' },
  Economy: { icon: Coins, tone: 'emerald' },
  Geography: { icon: MapPin, tone: 'blue' },
  History: { icon: Clock, tone: 'orange' },
  Metaphysics: { icon: Brain, tone: 'purple' },
  'Society & Politics': { icon: Users, tone: 'red' },
  Taxonomy: { icon: Atom, tone: 'cyan' },
  Governance: { icon: Landmark, tone: 'gov' },
  'Substrate Policy': { icon: BookLock, tone: 'policy' },
  'Treaties & Accords': { icon: Handshake, tone: 'treaty' },
  'Scientific Directives': { icon: Microscope, tone: 'science' },
  'AI Oversight': { icon: Brain, tone: 'ai' },
  'Declassified Archives': { icon: FileExclamationPoint, tone: 'declass' },
  'Civil Systems': { icon: Building2, tone: 'civil' },
  'Art & Culture': { icon: Palette, tone: 'fuchsia' },
  'Fabrication & Resources': { icon: Boxes, tone: 'slate' },
  'Robotics & AI': { icon: Cpu, tone: 'cyan' },
  'Digital Environments': { icon: SquareCode, tone: 'green' },
  'Augmentation & Interface': { icon: Brain, tone: 'purple' },
  'Energy & Physics': { icon: Zap, tone: 'yellow' },
  'Cognition & Consciousness': { icon: Microscope, tone: 'red' },
  'Governance & Ethics': { icon: Scale, tone: 'indigo' },
  'Medicine & Healthcare': { icon: Heart, tone: 'rose' },
  'Transport & Infrastructure': { icon: Building2, tone: 'amber' },
  'Identity & Selfhood': { icon: Brain, tone: 'blue' },
  'Technology & Progress': { icon: Microscope, tone: 'green' },
  'Ethics & Governance': { icon: Scale, tone: 'yellow' },
  'Rights & Personhood': { icon: Lock, tone: 'purple' },
  'Resource & Scarcity': { icon: Globe, tone: 'teal' },
  'Cultural Reaction': { icon: BookOpen, tone: 'orange' },
  'Existential Risk': { icon: Skull, tone: 'red' },
  'Post-Human Evolution': { icon: Dna, tone: 'fuchsia' },
  'Social Stratification & Class Systems': { icon: Users, tone: 'blue' },
  'Economic Structures & Contribution Systems': { icon: TrendingUp, tone: 'emerald' },
  'Civic Identity & Governance': { icon: Landmark, tone: 'amber' },
  'Community Formation & Social Networks': { icon: Network, tone: 'cyan' },
  'Cultural Cohesion & Fragmentation': { icon: Globe, tone: 'pink' },
  'Migration, Citizenship & Substrate Transition': { icon: GitBranch, tone: 'indigo' },
  'Social Adaptation to Emergent Phenomena': { icon: CircleAlert, tone: 'orange' },
  discovery: { icon: FlaskConical, tone: 'cyan' },
  conflict: { icon: Swords, tone: 'red' },
  philosophy: { icon: BrainCircuit, tone: 'purple' },
  emergence: { icon: Zap, tone: 'amber' },
  anomaly: { icon: Telescope, tone: 'pink' },
  culture: { icon: Palette, tone: 'fuchsia' },
};

const FILTER_FIELD: Record<string, string> = {
  archives: 'category',
  documents: 'category',
  html: 'category',
  pdf: 'category',
  glossary: 'category',
  metaphysics: 'category',
  mythology: 'mythType',
  taxonomy: 'type',
  ontology: 'category',
  culture: 'category',
  sociology: 'category',
  legislation: 'category',
  philosophy: 'category',
  timeline: 'category',
  religion: 'type',
  stratum: 'type',
  artifacts: 'category',
  technology: 'category',
  history: 'category',
};

function sectionCopy(stem: string, slug: string): { title: string; description: string } {
  const specific: Record<string, Record<string, { title: string; description: string }>> = {
    'octavian-archives': {
      history: { title: 'HISTORY', description: 'Major historical events with multiple factional perspectives.' },
      magocracy: { title: 'THE MAGOCRACY', description: 'Explore the Eight Spires, the Concordat, and the power structures that rule Octavia.' },
      characters: { title: 'CHARACTERS', description: 'The Guild of the Broken and the Architects of Order.' },
      metaphysics: { title: 'METAPHYSICS', description: 'The rigorous laws of the Ennead. Understand the source, the mechanism, and the cost of weaving reality.' },
      artifacts: { title: 'ARTIFACTS', description: 'The commodities of power. From volatile street-tech to the eternal regalia of the Spires.' },
      archives: { title: 'THE ARCHIVE', description: 'Recovered documents, blueprints, and forbidden texts from the history of Octavia.' },
      taxonomy: { title: 'TAXONOMY', description: 'The Magistratum\'s classification of ontological deviations, altered humans, and summoned entities.' },
    },
    'mallow-the-cat': {
      technology: { title: 'TECHNOLOGY', description: 'Story technologies and speculative mechanisms, including the quantum stabilisation accident.' },
      philosophy: { title: 'PHILOSOPHY', description: 'The questions of identity, responsibility, care, limits, and meaning beneath Mallow\'s final path.' },
    },
  };
  const titled = specific[slug]?.[stem];
  if (titled) return titled;
  const names: Record<string, string> = {
    history: 'HISTORY',
    timeline: 'TIMELINE',
    characters: 'CHARACTERS',
    factions: 'FACTIONS',
    magocracy: 'MAGOCRACY',
    glossary: 'GLOSSARY',
    metaphysics: 'METAPHYSICS',
    technology: 'TECHNOLOGY',
    artifacts: 'ARTIFACTS',
    philosophy: 'PHILOSOPHY',
    ontology: 'ONTOLOGY',
    taxonomy: 'TAXONOMY',
    mythology: 'MYTHOLOGY',
    religion: 'RELIGION',
    culture: 'CULTURE',
    sociology: 'SOCIOLOGY',
    legislation: 'LEGISLATION',
    stratum: 'STRATUM',
    documents: 'DOCUMENTS',
    archives: 'ARCHIVE',
    html: 'DOCUMENTS',
    pdf: 'DOCUMENTS',
    saga: 'THE SAGA',
    summary: 'SUMMARY',
  };
  return { title: names[stem] ?? stem.replace(/-/g, ' ').toUpperCase(), description: '' };
}

function eraWords(slug: string): Era {
  if (slug === 'octavian-archives') return { before: 'Pre-Concordat', after: 'Magocracy Era' };
  if (slug === 'mallow-the-cat') return { before: '', after: '' };
  return { before: 'BE', after: 'AE' };
}

function when(record: Rec, era: Era): string {
  const start = record.dateDecimal ?? record.dateStartDecimal ?? record.foundingDate;
  const end = record.dateEndDecimal;
  if (typeof start === 'string' && num(end) == null) return start;
  const from = num(start);
  const to = num(end);
  if (from == null && to == null) return text(record.period) || text(record.date);
  const left = from ?? to!;
  const right = to ?? from!;
  const side = (value: number) => {
    const word = value < 0 ? era.before : era.after;
    const amount = value < 0 ? Math.abs(value) : value;
    return word ? `${amount} ${word}` : String(amount);
  };
  if (left === right) return side(left);
  if ((left < 0) === (right < 0)) {
    const word = left < 0 ? era.before : era.after;
    const range = `${Math.abs(left)}-${Math.abs(right)}`;
    return word ? `${range} ${word}` : range;
  }
  return `${side(left)} – ${side(right)}`;
}

function yearOf(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') return value.split('/')[0] ?? value;
  return '';
}

function filterRecords(records: Rec[], query: string): Rec[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return records;
  return records.filter((record) => JSON.stringify(record).toLowerCase().includes(needle));
}

function byText(records: Rec[], field: string): Rec[] {
  return [...records].sort((left, right) => text(left[field]).localeCompare(text(right[field]), undefined, { sensitivity: 'base', numeric: true }));
}

function byNumber(records: Rec[], field: string): Rec[] {
  return [...records].sort((left, right) => (num(left[field]) ?? 0) - (num(right[field]) ?? 0));
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.split('/')[0]);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

const TERM_EDGE = String.raw`[\s.,;:!?()[\]{}'"<>\-\/—]`;

function lexiconSource(file: string, stem: string, catalog: Catalog): Array<{ file: string; record: Rec }> {
  const own = stem === 'glossary' || stem === 'metaphysics';
  const name = own ? file : 'glossary.en.json';
  return (catalog.get(name) ?? []).map((record) => ({ file: name, record }));
}

function buildLexicon(file: string, stem: string, catalog: Catalog): Lexicon {
  const fold = new Map<string, GlossHit[]>();
  const exact = new Map<string, GlossHit[]>();
  const rows = [...lexiconSource(file, stem, catalog)].sort((left, right) => text(right.record.term).length - text(left.record.term).length);
  for (const row of rows) {
    const hit: GlossHit = {
      id: text(row.record.id),
      file: row.file,
      term: text(row.record.term) || text(row.record.id),
      category: text(row.record.category),
      definition: text(row.record.definition) || text(row.record.summary) || text(row.record.description),
    };
    if (!hit.id) continue;
    const listed = Array.isArray(row.record.keywords) ? row.record.keywords.map(text).filter((keyword) => keyword.length > 1) : [];
    const keywords = listed.length ? listed : (hit.term ? [hit.term] : []);
    for (const keyword of keywords) pushHit(fold, keyword.toLowerCase(), hit);
    const acronym = row.record.keywordsAcronym;
    const acronyms = Array.isArray(acronym) ? acronym : acronym ? [acronym] : [];
    for (const item of acronyms) {
      const word = text(item);
      if (word.length > 1) pushHit(exact, word, hit);
    }
  }
  return {
    sectionFile: file,
    fold,
    exact,
    foldPattern: termPattern([...fold.keys()], true),
    exactPattern: termPattern([...exact.keys()], false),
    openTerm: () => {},
  };
}

function pushHit(map: Map<string, GlossHit[]>, keyword: string, hit: GlossHit) {
  const list = map.get(keyword) ?? [];
  list.push(hit);
  map.set(keyword, list);
}

function termPattern(keywords: string[], insensitive: boolean): RegExp | null {
  const unique = [...new Set(keywords)].sort((left, right) => right.length - left.length);
  if (!unique.length) return null;
  const body = unique.map((keyword) => keyword.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|');
  return new RegExp(`(^|${TERM_EDGE})(${body})(?=${TERM_EDGE}|$)`, insensitive ? 'gi' : 'g');
}

function pickHit(list: GlossHit[] | undefined, excludeId: string): GlossHit | null {
  if (!list) return null;
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const hit = list[index];
    if (hit && hit.id !== excludeId) return hit;
  }
  return null;
}

function highlightTerms(value: string, lexicon: Lexicon, excludeId: string): Array<{ kind: 'text'; text: string } | { kind: 'term'; text: string; hit: GlossHit }> {
  let parts: Array<{ kind: 'text'; text: string } | { kind: 'term'; text: string; hit: GlossHit }> = [{ kind: 'text', text: value }];
  if (lexicon.foldPattern) parts = applyTermPattern(parts, lexicon.foldPattern, (word) => pickHit(lexicon.fold.get(word.toLowerCase()), excludeId));
  if (lexicon.exactPattern) parts = applyTermPattern(parts, lexicon.exactPattern, (word) => pickHit(lexicon.exact.get(word), excludeId));
  return parts;
}

function applyTermPattern(
  parts: Array<{ kind: 'text'; text: string } | { kind: 'term'; text: string; hit: GlossHit }>,
  pattern: RegExp,
  resolve: (word: string) => GlossHit | null,
) {
  const next: typeof parts = [];
  for (const part of parts) {
    if (part.kind === 'term') {
      next.push(part);
      continue;
    }
    let last = 0;
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(part.text)) !== null) {
      const delimiter = match[1] ?? '';
      const word = match[2] ?? '';
      const start = match.index;
      if (start > last) next.push({ kind: 'text', text: part.text.slice(last, start) });
      if (delimiter) next.push({ kind: 'text', text: delimiter });
      const hit = resolve(word);
      next.push(hit ? { kind: 'term', text: word, hit } : { kind: 'text', text: word });
      last = start + delimiter.length + word.length;
      if (match[0].length === 0) pattern.lastIndex += 1;
    }
    if (last < part.text.length) next.push({ kind: 'text', text: part.text.slice(last) });
  }
  return next;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return '';
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => asList(item));
  if (value && typeof value === 'object') {
    const row = value as Rec;
    if (text(row.name) && text(row.description)) return [`${text(row.name)}: ${text(row.description)}`];
    if (text(row.text) && text(row.source)) return [`${text(row.text)} — ${text(row.source)}`];
    if (text(row.name) || text(row.title) || text(row.text)) return [text(row.name) || text(row.title) || text(row.text)];
    return Object.entries(row).flatMap(([name, entry]) => {
      const body = text(entry);
      if (body) return [`${name}: ${body}`];
      const nested = Array.isArray(entry) ? asList(entry) : [];
      return nested.length ? [`${name}: ${nested.join(', ')}`] : [];
    });
  }
  const single = text(value);
  return single ? [single] : [];
}

function keyOf(record: Rec, index: number): string {
  return `${text(record.id) || text(record.title) || text(record.name) || 'row'}:${index}`;
}

function cardId(record: Rec): string | undefined {
  const id = text(record.id);
  return id ? `soe-card-${id}` : undefined;
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function mark(icon: string, category = ''): ReactElement {
  const Icon = ICONS[icon.toLowerCase()] ?? (category.toLowerCase().includes('medicine') ? Heart : category.toLowerCase().includes('energy') ? Zap : Boxes);
  return <Icon size={18} aria-hidden />;
}
