import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Copy, GraduationCap, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';
import { subscribeDataChanged } from '../../mmg/api';
import { beginSplitDrag, Splitter } from '../journal/journalSplit';
import {
  REVIEW_BOARD_SPLIT_DEFAULT,
  REVIEW_BOARD_SPLIT_MAX,
  REVIEW_BOARD_SPLIT_MIN,
  clampReviewBoardSplit,
  readReviewBoardSplit,
  writeReviewBoardSplit,
} from './reviewBoardSplit';
import {
  DeleteConfirmModal,
  HatEditorModal,
  PersonalityEditorModal,
  type HatItem,
  type PersonalityCollectionSummary,
  type PersonalityItem,
} from './ReviewBoardCatalogueModals';

type Engine = { mode: 'model' | 'mock'; reason?: string; note?: string };
type ReviewModeBadgeInfo = { mode: 'model' | 'mock' | 'mixed' | 'none'; label: string; liveModel: boolean };
type Preset = { id: string; name: string; description: string; hatIds: string[]; families: string[] };
type Example = { id: string; title: string; blurb: string; contentType: string; panelSize: number };
type ReviewRow = {
  id: string;
  title: string;
  state: string;
  contentType: string;
  hats: number;
  engines?: string[];
  reviewMode?: ReviewModeBadgeInfo;
  fixture?: boolean;
  updatedAt: string;
  verdict?: string;
};
type BoardState = {
  ok?: boolean;
  ready?: boolean;
  message?: string;
  disclaimer?: string;
  presets?: Preset[];
  examples?: Example[];
  reviews?: ReviewRow[];
  hats?: HatItem[];
  categories?: Record<string, string>;
  personalities?: {
    total: number;
    items?: PersonalityItem[];
    collections: PersonalityCollectionSummary[];
  };
  engine?: Engine;
  liveReviewAvailable?: boolean;
  liveReviewHint?: string;
  analyst?: { id: string; name: string } | null;
  contentTypes?: string[];
};

type ReviewDetail = {
  id: string;
  title: string;
  fixture?: boolean;
  simulated?: boolean;
  source: { title: string; contentType: string; versionHash: string };
  config: { objective: string; intendedAudience: string };
  hats: Array<{ id: string; name: string; target: boolean; mode: string; selectedBecause: string }>;
  runs: Array<{
    hatId: string;
    state: string;
    engine: string;
    output?: { reaction: string; wouldContinue: string; scores: Array<{ criterion: string; score: number }> };
    coverage: { directlyRead: number[]; segmentsTotal: number; fromNotes: boolean };
    integrity: { issues: string[] };
  }>;
  report?: {
    executiveSummary: string;
    target: { summary: string; verdict: string };
    findings: Array<{ kind: string; text: string }>;
    recommendations: Array<{ text: string; severity: string; status: string }>;
    preserve: string[];
    criteria: Array<{ label: string; mean: number; agreement: string; min: number; max: number }>;
    integrity: { correlationNote?: string; hatsCompleted: number; hatsTotal: number };
    disclaimer: string;
  };
};

type Tab = 'overview' | 'examples' | 'new' | 'history' | 'personalities' | 'presets';

const MODE_LABELS: Record<'model' | 'mock' | 'mixed' | 'none', string> = {
  mock: 'Simulated reader response (offline mock — not a model review)',
  model: 'Simulated reader response (live model)',
  mixed: 'Simulated reader response (mixed — includes offline mock runs, not a full live model review)',
  none: 'No live model review completed (incomplete / failed — not a model review)',
};

function resolveBadgeInfo(input: {
  reviewMode?: ReviewModeBadgeInfo;
  demonstration?: boolean;
  fixture?: boolean;
  runs?: Array<{ state: string; engine: string; model?: string; output?: unknown }>;
  engines?: string[];
  state?: string;
}): ReviewModeBadgeInfo {
  if (input.reviewMode) return input.reviewMode;
  if (input.demonstration || input.fixture) {
    return { mode: 'mock', label: MODE_LABELS.mock, liveModel: false };
  }
  if (input.runs) {
    const finished = input.runs.filter((r) => (r.state === 'completed' || r.state === 'partial') && Boolean(r.output));
    if (!finished.length) {
      if (input.runs.some((r) => r.engine === 'mock' || r.engine === 'fixture')) {
        return { mode: 'mock', label: MODE_LABELS.mock, liveModel: false };
      }
      return { mode: 'none', label: MODE_LABELS.none, liveModel: false };
    }
    const hasMock = finished.some((r) => r.engine === 'mock' || r.engine === 'fixture');
    const hasLive = finished.some((r) => r.engine === 'model' || (r.engine === 'cache' && Boolean(r.model)));
    if (hasLive && !hasMock) return { mode: 'model', label: MODE_LABELS.model, liveModel: true };
    if (hasLive && hasMock) return { mode: 'mixed', label: MODE_LABELS.mixed, liveModel: false };
    return { mode: 'mock', label: MODE_LABELS.mock, liveModel: false };
  }
  const engines = input.engines ?? [];
  const hasMock = engines.some((e) => e === 'mock' || e === 'fixture');
  const hasLive = engines.some((e) => e === 'model');
  if (input.state && input.state !== 'completed' && input.state !== 'partial') {
    return hasMock
      ? { mode: 'mock', label: MODE_LABELS.mock, liveModel: false }
      : { mode: 'none', label: MODE_LABELS.none, liveModel: false };
  }
  if (hasLive && !hasMock) return { mode: 'model', label: MODE_LABELS.model, liveModel: true };
  if (hasLive && hasMock) return { mode: 'mixed', label: MODE_LABELS.mixed, liveModel: false };
  return { mode: 'mock', label: MODE_LABELS.mock, liveModel: false };
}

function ReviewModeBadge({ info }: { info: ReviewModeBadgeInfo }) {
  return (
    <span
      className={`rb-mode-badge rb-mode-badge--${info.mode}`}
      data-testid="review-mode-badge"
      data-review-mode={info.mode}
      role="status"
    >
      {info.label}
    </span>
  );
}

export function ReviewBoardPage() {
  const [state, setState] = useState<BoardState | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [panelFilter, setPanelFilter] = useState<string>('all');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<{ review: ReviewDetail; markdown: string; demonstration?: boolean; reviewMode?: ReviewModeBadgeInfo } | null>(null);
  const [catalogueSubTab, setCatalogueSubTab] = useState<'personalities' | 'hats'>('personalities');
  const [personalityQuery, setPersonalityQuery] = useState('');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [hatQuery, setHatQuery] = useState('');
  const [editingPersonality, setEditingPersonality] = useState<PersonalityItem | null | undefined>(undefined);
  const [editingHat, setEditingHat] = useState<HatItem | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'personality' | 'hat'; id: string; name: string } | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [contentType, setContentType] = useState('blog_post');
  const [audience, setAudience] = useState('');
  const [objective, setObjective] = useState('');
  const [presetId, setPresetId] = useState('');
  const [depth, setDepth] = useState<'quick' | 'standard' | 'comprehensive'>('standard');
  const [splitPercent, setSplitPercent] = useState<number>(() => readReviewBoardSplit());
  const [isResizing, setIsResizing] = useState(false);
  const splitPercentRef = useRef(splitPercent);
  const splitHostRef = useRef<HTMLDivElement | null>(null);
  splitPercentRef.current = splitPercent;

  const handleSplitPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !splitHostRef.current) return;
    setIsResizing(true);
    beginSplitDrag(
      event,
      splitHostRef.current,
      (percent) => {
        const next = clampReviewBoardSplit(percent);
        splitPercentRef.current = next;
        setSplitPercent(next);
      },
      () => {
        setIsResizing(false);
        const saved = writeReviewBoardSplit(splitPercentRef.current);
        splitPercentRef.current = saved;
        setSplitPercent(saved);
      },
    );
  }, []);

  const handleSplitStep = useCallback((delta: number) => {
    const next = writeReviewBoardSplit(splitPercentRef.current + delta);
    splitPercentRef.current = next;
    setSplitPercent(next);
  }, []);

  const handleSplitReset = useCallback(() => {
    const reset = writeReviewBoardSplit(REVIEW_BOARD_SPLIT_DEFAULT);
    splitPercentRef.current = reset;
    setSplitPercent(reset);
  }, []);

  const load = useCallback(async () => {
    if (!window.mmg?.workforce?.reviewBoardState) return;
    const result = (await window.mmg.workforce.reviewBoardState()) as BoardState;
    setState(result);
    if (result.message && !result.ok) flashStatus(result.message, 'warning');
  }, []);

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => {
      void load();
    });
  }, [load]);

  const openExample = async (exampleId: string) => {
    setBusy(true);
    try {
      const result = (await window.mmg.workforce.reviewBoardExample({ exampleId })) as {
        ok?: boolean;
        message?: string;
        review?: ReviewDetail;
        markdown?: string;
        demonstration?: boolean;
        reviewMode?: ReviewModeBadgeInfo;
      };
      if (!result.ok || !result.review) {
        flashStatus(result.message ?? 'Could not open the demonstration.', 'warning');
        return;
      }
      setDetail({ review: result.review, markdown: result.markdown ?? '', demonstration: true, ...(result.reviewMode ? { reviewMode: result.reviewMode } : {}) });
      setTab('examples');
    } finally {
      setBusy(false);
    }
  };

  const openReview = async (reviewId: string) => {
    setBusy(true);
    try {
      const result = (await window.mmg.workforce.reviewBoardGet({ reviewId })) as {
        ok?: boolean;
        message?: string;
        review?: ReviewDetail;
        markdown?: string;
        reviewMode?: ReviewModeBadgeInfo;
      };
      if (!result.ok || !result.review) {
        flashStatus(result.message ?? 'Review not found.', 'warning');
        return;
      }
      setDetail({ review: result.review, markdown: result.markdown ?? '', ...(result.reviewMode ? { reviewMode: result.reviewMode } : {}) });
      setTab('history');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!text.trim()) {
      flashStatus('Paste something to review first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const result = (await window.mmg.workforce.reviewBoardSubmit({
        title: title.trim() || 'Untitled',
        text,
        contentType,
        intendedAudience: audience,
        objective,
        depth,
        ...(presetId ? { presetId } : { preferPersonalities: true }),
        start: true,
      })) as { ok?: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Queued.' : 'Could not start.'), result.ok ? 'success' : 'warning');
      if (result.ok) {
        setTab('history');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const activeHats = useMemo(
    () => (state?.hats ?? []).filter((hat) => hat.status === 'active'),
    [state],
  );

  const hats = useMemo(() => {
    const q = hatQuery.trim().toLowerCase();
    return activeHats
      .filter((hat) => !q || `${hat.name} ${hat.description} ${hat.category} ${hat.kind}`.toLowerCase().includes(q));
  }, [activeHats, hatQuery]);

  const activePersonalities = useMemo(
    () => (state?.personalities?.items ?? []).filter((item) => item.status === 'active'),
    [state],
  );

  const collectionNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of state?.personalities?.collections ?? []) map.set(c.id, c.name);
    return map;
  }, [state]);

  const filteredPersonalities = useMemo(() => {
    const q = personalityQuery.trim().toLowerCase();
    return activePersonalities.filter((item) => {
      if (collectionFilter === 'custom') {
        if (item.collectionId) return false;
      } else if (collectionFilter !== 'all') {
        if (item.collectionId !== collectionFilter) return false;
      }
      if (!q) return true;
      const haystack = `${item.name} ${item.description} ${(item.tags ?? []).join(' ')} ${item.collectionId ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [activePersonalities, collectionFilter, personalityQuery]);

  const handleDuplicateHat = async (hat: HatItem) => {
    setBusy(true);
    try {
      const result = (await window.mmg.workforce.reviewBoardDuplicateHat({ hatId: hat.id })) as {
        ok?: boolean;
        message?: string;
      };
      if (!result.ok) {
        flashStatus(result.message ?? 'Could not duplicate hat.', 'warning');
        return;
      }
      flashStatus(`Duplicated "${hat.name}".`, 'success');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const result =
        deleteTarget.kind === 'personality'
          ? ((await window.mmg.workforce.reviewBoardDeletePersonality({ personalityId: deleteTarget.id })) as {
              ok?: boolean;
              message?: string;
            })
          : ((await window.mmg.workforce.reviewBoardDeleteHat({ hatId: deleteTarget.id })) as {
              ok?: boolean;
              message?: string;
            });
      if (!result.ok) {
        flashStatus(result.message ?? `Could not delete ${deleteTarget.kind}.`, 'warning');
        return;
      }
      flashStatus(`Removed "${deleteTarget.name}".`, 'success');
      setDeleteTarget(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<[Tab, string]> = [
    ['overview', 'Overview'],
    ['examples', 'Examples'],
    ['new', 'New review'],
    ['history', 'History'],
    ['personalities', 'Personalities & hats'],
    ['presets', 'Panels'],
  ];

  return (
    <div className="review-board-page" data-testid="review-board-page">
      <div className="page-header-row">
        <PageTitle hint="Simulated reader perspectives. Not market research. Never publication approval.">
          Audience Review Board
        </PageTitle>
      </div>

      {state?.ready ? (
        <div className="capability-probe" data-testid="review-board-ready" style={{ marginBottom: 12 }}>
          <strong>Ready to use</strong>
          <p style={{ margin: '6px 0 0' }}>
            Evaluate articles, books, marketing materials and documents using simulated reader perspectives.
            Browse personalities and demonstration reviews without a model. Live reviews need an Audience Review Analyst and a configured provider.
          </p>
          <div className="toolbar" style={{ gap: 16, marginTop: 10, flexWrap: 'wrap' }}>
            <span><strong>{state.personalities?.total ?? 0}</strong> personalities</span>
            <span><strong>{state.presets?.length ?? 0}</strong> panel presets</span>
            <span><strong>{state.examples?.length ?? 0}</strong> example reviews</span>
            <span data-testid="review-board-engine">
              {!state.analyst
                ? 'No Audience Review Analyst hired (examples only)'
                : state.engine?.mode === 'mock'
                  ? 'Offline mock reviewer active'
                  : 'Live model ready'}
            </span>
          </div>
          {state.liveReviewHint ? <p className="muted" style={{ marginTop: 8 }}>{state.liveReviewHint}</p> : null}
        </div>
      ) : null}

      <div className="documents-view-toggle" role="tablist" aria-label="Review Board views">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className={`documents-view-toggle-btn${tab === id ? ' is-active' : ''}`}
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div style={{ display: 'grid', gap: 16, marginTop: 12 }}>
          <section className="capability-probe">
            <div className="rb-section-head">
              <h2>Available review panels</h2>
              <div className="rb-filter-strip" role="tablist" aria-label="Filter review panels">
                {[
                  ['all', 'All'],
                  ['fiction', 'Fiction'],
                  ['scholarly', 'Scholarly'],
                  ['blog', 'Blog'],
                  ['marketing', 'Marketing'],
                  ['social', 'Social'],
                  ['instructional', 'Instructional'],
                  ['video', 'Video'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={panelFilter === key}
                    className={`rb-filter-chip${panelFilter === key ? ' is-active' : ''}`}
                    onClick={() => setPanelFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="rb-panel-grid">
              {(state?.presets ?? [])
                .filter((preset) => panelFilter === 'all' || preset.families.includes(panelFilter))
                .map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="rb-panel-card"
                    onClick={() => {
                      setPresetId(preset.id);
                      setTab('new');
                    }}
                  >
                    <strong className="rb-panel-title">{preset.name}</strong>
                    <div className="rb-panel-desc">{preset.description}</div>
                    <div className="rb-panel-tags">
                      {preset.families.slice(0, 3).map((fam) => (
                        <span key={fam} className="rb-panel-tag">{fam}</span>
                      ))}
                    </div>
                  </button>
                ))}
            </div>
          </section>
          <section className="capability-probe">
            <h2>Try a demonstration</h2>
            <p className="muted">Offline mock reviewer — no tokens. Open any example to see five distinct reactions and a consolidated report.</p>
            <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap' }}>
              {(state?.examples ?? []).map((example) => (
                <button key={example.id} type="button" className="btn" disabled={busy} onClick={() => void openExample(example.id)}>
                  {example.title}
                </button>
              ))}
            </div>
          </section>
          <p className="muted">{state?.disclaimer}</p>
        </div>
      ) : null}

      {tab === 'examples' ? (
        <div
          ref={splitHostRef}
          className={`rb-split${isResizing ? ' is-resizing' : ''}`}
          style={{ gridTemplateColumns: `${splitPercent}% 10px minmax(0, 1fr)` }}
        >
          <section className="capability-probe">
            <h2>Demonstration materials</h2>
            <ul className="workforce-assignment-list">
              {(state?.examples ?? []).map((example) => (
                <li key={example.id}>
                  <button type="button" className="btn linkish" disabled={busy} onClick={() => void openExample(example.id)}>
                    {example.title}
                  </button>
                  <div className="muted">{example.blurb}</div>
                </li>
              ))}
            </ul>
          </section>
          <Splitter
            className="rb-split-resizer"
            testId="review-board-splitter"
            label="Resize demonstration list and review panel"
            title="Drag to resize panels (double-click to reset)"
            value={splitPercent}
            min={REVIEW_BOARD_SPLIT_MIN}
            max={REVIEW_BOARD_SPLIT_MAX}
            onPointerDown={handleSplitPointerDown}
            onStep={handleSplitStep}
            onDoubleClick={handleSplitReset}
          />
          <ReviewDetailPane detail={detail} demonstration />
        </div>
      ) : null}

      {tab === 'new' ? (
        <section className="capability-probe" style={{ marginTop: 12 }} data-testid="review-board-new">
          <h2>New review</h2>
          {!state?.liveReviewAvailable ? (
            <p className="muted">{state?.liveReviewHint ?? 'Live review needs a model. You can still open demonstrations.'}</p>
          ) : null}
          <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <input className="rb-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" style={{ minWidth: 180 }} />
            <select className="rb-select" value={contentType} onChange={(e) => setContentType(e.target.value)}>
              {(state?.contentTypes ?? ['blog_post']).map((type) => (
                <option key={type} value={type}>{type.replaceAll('_', ' ')}</option>
              ))}
            </select>
            <select className="rb-select" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              <option value="">Auto panel (personalities)</option>
              {(state?.presets ?? []).map((preset) => (
                <option key={preset.id} value={preset.id}>{preset.name}</option>
              ))}
            </select>
            <select className="rb-select" value={depth} onChange={(e) => setDepth(e.target.value as typeof depth)}>
              <option value="quick">Quick (3)</option>
              <option value="standard">Standard (5)</option>
              <option value="comprehensive">Comprehensive</option>
            </select>
          </div>
          <input className="rb-input" value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Intended audience" style={{ width: '100%', marginBottom: 8 }} />
          <input className="rb-input" value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="What do you want to learn from the panel?" style={{ width: '100%', marginBottom: 8 }} />
          <textarea className="rb-textarea" value={text} onChange={(e) => setText(e.target.value)} rows={12} placeholder="Paste the exact text to review…" />
          <div className="toolbar" style={{ gap: 8, marginTop: 10 }}>
            <button type="button" className="btn primary" disabled={busy || !text.trim() || !state?.analyst} onClick={() => void submit()}>
              Run review
            </button>
          </div>
        </section>
      ) : null}

      {tab === 'history' ? (
        <div
          ref={splitHostRef}
          className={`rb-split${isResizing ? ' is-resizing' : ''}`}
          style={{ gridTemplateColumns: `${splitPercent}% 10px minmax(0, 1fr)` }}
        >
          <section className="capability-probe">
            <h2>Reviews in this library</h2>
            <ul className="workforce-assignment-list">
              {(state?.reviews ?? []).length === 0 ? <li className="muted">No library reviews yet. Open an example or submit your own.</li> : null}
              {(state?.reviews ?? []).map((review) => {
                const badge = resolveBadgeInfo({ reviewMode: review.reviewMode, fixture: review.fixture, engines: review.engines, state: review.state });
                return (
                  <li key={review.id}>
                    <button type="button" className="btn linkish" disabled={busy} onClick={() => void openReview(review.id)}>
                      {review.title}
                    </button>
                    <div style={{ marginTop: 4 }}>
                      <ReviewModeBadge info={badge} />
                    </div>
                    <div className="muted" style={{ marginTop: 4 }}>
                      {review.state}
                      {review.fixture ? ' · demonstration fixture' : ''}
                      {review.verdict ? ` · ${review.verdict}` : ''}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
          <Splitter
            className="rb-split-resizer"
            testId="review-board-splitter"
            label="Resize review history list and detail panel"
            title="Drag to resize panels (double-click to reset)"
            value={splitPercent}
            min={REVIEW_BOARD_SPLIT_MIN}
            max={REVIEW_BOARD_SPLIT_MAX}
            onPointerDown={handleSplitPointerDown}
            onStep={handleSplitStep}
            onDoubleClick={handleSplitReset}
          />
          <ReviewDetailPane detail={detail} />
        </div>
      ) : null}

      {tab === 'personalities' ? (
        <section className="capability-probe" style={{ marginTop: 12 }} data-testid="review-board-catalogue">
          <div className="rb-catalogue-head">
            <div className="kf-subnav" role="tablist" aria-label="Personalities and hats">
              <button
                type="button"
                role="tab"
                aria-selected={catalogueSubTab === 'personalities'}
                className={`folio-mode-tab${catalogueSubTab === 'personalities' ? ' is-active' : ''}`}
                onClick={() => setCatalogueSubTab('personalities')}
              >
                <Users size={13} />
                <span>Personalities ({activePersonalities.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={catalogueSubTab === 'hats'}
                className={`folio-mode-tab${catalogueSubTab === 'hats' ? ' is-active' : ''}`}
                onClick={() => setCatalogueSubTab('hats')}
              >
                <GraduationCap size={13} />
                <span>Hats ({activeHats.length})</span>
              </button>
            </div>
            <div className="rb-catalogue-actions">
              <input
                className="rb-input rb-catalogue-search"
                value={catalogueSubTab === 'personalities' ? personalityQuery : hatQuery}
                onChange={(e) =>
                  catalogueSubTab === 'personalities'
                    ? setPersonalityQuery(e.target.value)
                    : setHatQuery(e.target.value)
                }
                placeholder={catalogueSubTab === 'personalities' ? 'Search personalities…' : 'Search hats…'}
                aria-label={catalogueSubTab === 'personalities' ? 'Search personalities' : 'Search hats'}
              />
              {catalogueSubTab === 'personalities' ? (
                <button
                  type="button"
                  className="btn primary"
                  data-testid="rb-new-personality-btn"
                  onClick={() => setEditingPersonality(null)}
                >
                  <Plus size={14} /> New personality
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  data-testid="rb-new-hat-btn"
                  onClick={() => setEditingHat(null)}
                >
                  <Plus size={14} /> New hat
                </button>
              )}
            </div>
          </div>

          {catalogueSubTab === 'personalities' ? (
            <>
              <div className="rb-filter-strip" role="tablist" aria-label="Filter personalities by collection" style={{ marginBottom: 12 }}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={collectionFilter === 'all'}
                  className={`rb-filter-chip${collectionFilter === 'all' ? ' is-active' : ''}`}
                  onClick={() => setCollectionFilter('all')}
                >
                  All ({activePersonalities.length})
                </button>
                {(state?.personalities?.collections ?? []).map((collection) => (
                  <button
                    key={collection.id}
                    type="button"
                    role="tab"
                    aria-selected={collectionFilter === collection.id}
                    className={`rb-filter-chip${collectionFilter === collection.id ? ' is-active' : ''}`}
                    onClick={() => setCollectionFilter(collection.id)}
                  >
                    {collection.name} ({collection.count})
                  </button>
                ))}
                <button
                  type="button"
                  role="tab"
                  aria-selected={collectionFilter === 'custom'}
                  className={`rb-filter-chip${collectionFilter === 'custom' ? ' is-active' : ''}`}
                  onClick={() => setCollectionFilter('custom')}
                >
                  Custom ({activePersonalities.filter((p) => !p.collectionId).length})
                </button>
              </div>

              <ul className="workforce-assignment-list rb-catalogue-list" data-testid="rb-personalities-list">
                {filteredPersonalities.length === 0 ? (
                  <li className="muted">No personalities match this filter.</li>
                ) : null}
                {filteredPersonalities.map((person) => (
                  <li key={person.id} className="rb-catalogue-row">
                    <div className="rb-catalogue-row-main">
                      <div className="rb-catalogue-row-title">
                        <strong>{person.name}</strong>
                        {person.collectionId ? (
                          <span className="rb-panel-tag">
                            {collectionNames.get(person.collectionId) ?? person.collectionId}
                          </span>
                        ) : (
                          <span className="rb-panel-tag">Custom</span>
                        )}
                        {(person.tags ?? []).slice(0, 4).map((tag) => (
                          <span key={tag} className="rb-panel-tag">{tag}</span>
                        ))}
                      </div>
                      <div className="muted">{person.description}</div>
                    </div>
                    <div className="rb-catalogue-row-actions">
                      <button
                        type="button"
                        className="kf-icon-btn is-accent"
                        title={`Edit ${person.name}`}
                        aria-label={`Edit ${person.name}`}
                        disabled={busy}
                        onClick={() => setEditingPersonality(person)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn is-danger"
                        title={`Delete ${person.name}`}
                        aria-label={`Delete ${person.name}`}
                        disabled={busy}
                        onClick={() => setDeleteTarget({ kind: 'personality', id: person.id, name: person.name })}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <ul className="workforce-assignment-list rb-catalogue-list" data-testid="rb-hats-list">
              {hats.length === 0 ? (
                <li className="muted">No hats match your search.</li>
              ) : null}
              {hats.map((hat) => (
                <li key={hat.id} className="rb-catalogue-row">
                  <div className="rb-catalogue-row-main">
                    <div className="rb-catalogue-row-title">
                      <strong>{hat.name}</strong>
                      <span className="rb-panel-tag">
                        {state?.categories?.[hat.category] ?? hat.category.replaceAll('_', ' ')}
                      </span>
                      <span className="rb-panel-tag">{hat.kind}</span>
                    </div>
                    <div className="muted">{hat.description}</div>
                  </div>
                  <div className="rb-catalogue-row-actions">
                    <button
                      type="button"
                      className="kf-icon-btn is-info"
                      title={`Duplicate ${hat.name}`}
                      aria-label={`Duplicate ${hat.name}`}
                      disabled={busy}
                      onClick={() => void handleDuplicateHat(hat)}
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="kf-icon-btn is-accent"
                      title={`Edit ${hat.name}`}
                      aria-label={`Edit ${hat.name}`}
                      disabled={busy}
                      onClick={() => setEditingHat(hat)}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="kf-icon-btn is-danger"
                      title={`Delete ${hat.name}`}
                      aria-label={`Delete ${hat.name}`}
                      disabled={busy}
                      onClick={() => setDeleteTarget({ kind: 'hat', id: hat.id, name: hat.name })}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {editingPersonality !== undefined ? (
        <PersonalityEditorModal
          initial={editingPersonality}
          collections={state?.personalities?.collections ?? []}
          onClose={() => setEditingPersonality(undefined)}
          onSaved={load}
        />
      ) : null}

      {editingHat !== undefined ? (
        <HatEditorModal
          initial={editingHat}
          categories={state?.categories}
          onClose={() => setEditingHat(undefined)}
          onSaved={load}
        />
      ) : null}

      {deleteTarget ? (
        <DeleteConfirmModal
          kind={deleteTarget.kind}
          name={deleteTarget.name}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      ) : null}

      {tab === 'presets' ? (
        <section className="capability-probe" style={{ marginTop: 12 }}>
          <h2>Panel presets</h2>
          <ul className="workforce-assignment-list">
            {(state?.presets ?? []).map((preset) => (
              <li key={preset.id}>
                <strong>{preset.name}</strong>
                <div className="muted">{preset.description}</div>
                <div className="muted">{preset.hatIds.length} reviewers</div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function ReviewDetailPane({ detail, demonstration }: { detail: { review: ReviewDetail; markdown: string; demonstration?: boolean; reviewMode?: ReviewModeBadgeInfo } | null; demonstration?: boolean }) {
  if (!detail) {
    return (
      <section className="capability-probe">
        <h2>{demonstration ? 'Demonstration review' : 'Review'}</h2>
        <p className="muted">Select an item to inspect individual reactions and the consolidated report.</p>
      </section>
    );
  }
  const { review } = detail;
  const badge = resolveBadgeInfo({
    reviewMode: detail.reviewMode,
    demonstration: detail.demonstration || demonstration,
    fixture: review.fixture,
    runs: review.runs,
  });
  return (
    <section className="capability-probe" data-testid="review-board-detail">
      <h2>{review.title}</h2>
      <div style={{ margin: '6px 0 10px' }}>
        <ReviewModeBadge info={badge} />
      </div>
      {(detail.demonstration || review.fixture) ? (
        <p className="muted">Bundled demonstration — offline mock reviewer. Not a live model run.</p>
      ) : null}
      <p>{review.report?.executiveSummary}</p>
      <p className="muted">{review.report?.target.summary}</p>
      {review.report?.integrity.correlationNote ? <p className="muted">{review.report.integrity.correlationNote}</p> : null}
      <h3>Panel</h3>
      <ul>
        {review.hats.map((hat) => (
          <li key={hat.id}>{hat.name}{hat.target ? ' (intended reader)' : ''} · {hat.mode}</li>
        ))}
      </ul>
      <h3>Individual reactions</h3>
      {review.runs.map((run) => {
        const hat = review.hats.find((item) => item.id === run.hatId || item.id.endsWith(run.hatId) || run.hatId === item.id);
        return (
          <div key={run.hatId} style={{ marginBottom: 12 }}>
            <strong>{hat?.name ?? run.hatId}</strong>
            <span className="muted"> · {run.engine} · {run.state}</span>
            {run.output?.reaction ? <blockquote style={{ margin: '6px 0' }}>{run.output.reaction}</blockquote> : null}
          </div>
        );
      })}
      {review.report?.findings?.length ? (
        <>
          <h3>Findings</h3>
          <ul>
            {review.report.findings.map((item, index) => (
              <li key={`${item.kind}-${index}`}>{item.text}</li>
            ))}
          </ul>
        </>
      ) : null}
      {review.report?.recommendations?.length ? (
        <>
          <h3>Recommendations</h3>
          <ul>
            {review.report.recommendations.map((item, index) => (
              <li key={index}>{item.text}</li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="muted">{review.report?.disclaimer}</p>
    </section>
  );
}
