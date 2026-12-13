import { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';

export type PersonalityCollectionSummary = {
  id: string;
  name: string;
  count: number;
};

export type PersonalityItem = {
  id: string;
  version?: string;
  name: string;
  description: string;
  collectionId?: string;
  tags?: string[];
  status: string;
  author?: string;
  profile?: {
    lifeStage?: string;
    education?: string;
    readingExperience?: string;
    preferredGenres?: string[];
    favouriteTopics?: string[];
    dislikedElements?: string[];
    motivations?: string[];
    expectations?: string[];
    [key: string]: unknown;
  };
  traits?: Record<string, number>;
  behaviour?: {
    readingStyle?: string;
    feedbackStyle?: string;
    verbosity?: 'brief' | 'moderate' | 'elaborate';
    criticismStyle?: string;
    formality?: string;
    attentionTriggers?: string[];
    disengagementTriggers?: string[];
    [key: string]: unknown;
  };
  knowledge?: {
    baseline?: string;
    spoilerPolicy?: 'submitted_content_only' | 'informed_context_ok' | 'series_aware';
    [key: string]: unknown;
  };
  applicability?: Record<string, unknown>;
  reviewGuidance?: {
    focus?: string[];
    instruction?: string;
    [key: string]: unknown;
  };
};

export type HatItem = {
  id: string;
  version?: number;
  name: string;
  description: string;
  category: string;
  kind: 'reader' | 'specialist' | string;
  perspective?: string;
  families?: string[] | 'any';
  readingMode?: 'cold' | 'informed' | string;
  familiarity?: 'newcomer' | 'some' | 'expert' | 'returning_fan' | string;
  attention?: string;
  scope?: string;
  owner?: string;
  status: string;
  readingPreferences?: string[];
  genrePreferences?: string[];
  motivations?: string[];
  expectations?: string[];
  objections?: string[];
  emphasis?: string[];
  audienceTags?: string[];
  facets?: string[];
  sourceDescription?: string;
};

const KEY_TRAITS: Array<{ key: string; label: string }> = [
  { key: 'curiosity', label: 'Curiosity' },
  { key: 'patience', label: 'Patience' },
  { key: 'skepticism', label: 'Skepticism' },
  { key: 'empathy', label: 'Empathy' },
  { key: 'analyticalDepth', label: 'Analytical depth' },
  { key: 'emotionalEngagement', label: 'Emotional engagement' },
  { key: 'noveltySeeking', label: 'Novelty seeking' },
  { key: 'needForClarity', label: 'Need for clarity' },
  { key: 'detailOrientation', label: 'Detail orientation' },
];

const RUBRIC_FAMILIES = [
  'fiction',
  'scholarly',
  'blog',
  'social',
  'video',
  'marketing',
  'instructional',
  'general',
] as const;

const DEFAULT_CATEGORIES: Record<string, string> = {
  young_readers: 'Young readers',
  fiction: 'Fiction',
  scholarly: 'Scholarly',
  behaviour: 'Behaviour',
  marketing: 'Marketing',
  editorial: 'Editorial',
  organisation: 'Organisation',
  custom: 'Custom',
};

function parseCsv(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function joinCsv(items?: string[]): string {
  return Array.isArray(items) ? items.join(', ') : '';
}

function defaultTraits(existing?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { key } of KEY_TRAITS) {
    const val = existing?.[key];
    out[key] = typeof val === 'number' && Number.isFinite(val) ? val : 0.55;
  }
  return out;
}

export function PersonalityEditorModal({
  initial,
  collections,
  onClose,
  onSaved,
}: {
  initial: PersonalityItem | null;
  collections: PersonalityCollectionSummary[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = Boolean(initial);
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [collectionId, setCollectionId] = useState(initial?.collectionId ?? '');
  const [tagsText, setTagsText] = useState(joinCsv(initial?.tags));
  const [lifeStage, setLifeStage] = useState(initial?.profile?.lifeStage ?? '');
  const [readingExperience, setReadingExperience] = useState(initial?.profile?.readingExperience ?? '');
  const [preferredGenresText, setPreferredGenresText] = useState(joinCsv(initial?.profile?.preferredGenres));
  const [favouriteTopicsText, setFavouriteTopicsText] = useState(joinCsv(initial?.profile?.favouriteTopics));
  const [motivationsText, setMotivationsText] = useState(joinCsv(initial?.profile?.motivations));
  const [expectationsText, setExpectationsText] = useState(joinCsv(initial?.profile?.expectations));
  const [traits, setTraits] = useState<Record<string, number>>(() => defaultTraits(initial?.traits));
  const [readingStyle, setReadingStyle] = useState(initial?.behaviour?.readingStyle ?? 'steady');
  const [feedbackStyle, setFeedbackStyle] = useState(initial?.behaviour?.feedbackStyle ?? 'informal_direct');
  const [verbosity, setVerbosity] = useState<'brief' | 'moderate' | 'elaborate'>(initial?.behaviour?.verbosity ?? 'moderate');
  const [behaviourNotes, setBehaviourNotes] = useState(initial?.reviewGuidance?.instruction ?? '');
  const [saving, setSaving] = useState(false);

  const baseline = useMemo(
    () =>
      JSON.stringify({
        name: initial?.name ?? '',
        description: initial?.description ?? '',
        collectionId: initial?.collectionId ?? '',
        tagsText: joinCsv(initial?.tags),
        lifeStage: initial?.profile?.lifeStage ?? '',
        readingExperience: initial?.profile?.readingExperience ?? '',
        preferredGenresText: joinCsv(initial?.profile?.preferredGenres),
        favouriteTopicsText: joinCsv(initial?.profile?.favouriteTopics),
        motivationsText: joinCsv(initial?.profile?.motivations),
        expectationsText: joinCsv(initial?.profile?.expectations),
        traits: defaultTraits(initial?.traits),
        readingStyle: initial?.behaviour?.readingStyle ?? 'steady',
        feedbackStyle: initial?.behaviour?.feedbackStyle ?? 'informal_direct',
        verbosity: initial?.behaviour?.verbosity ?? 'moderate',
        behaviourNotes: initial?.reviewGuidance?.instruction ?? '',
      }),
    [initial],
  );

  const currentSnapshot = JSON.stringify({
    name,
    description,
    collectionId,
    tagsText,
    lifeStage,
    readingExperience,
    preferredGenresText,
    favouriteTopicsText,
    motivationsText,
    expectationsText,
    traits,
    readingStyle,
    feedbackStyle,
    verbosity,
    behaviourNotes,
  });

  const dirty = currentSnapshot !== baseline;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (dirty) {
        flashStatus(blockedDismissMessage(), 'warning');
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dirty, onClose]);

  const handleSave = async () => {
    if (!name.trim()) {
      flashStatus('Give the personality a name.', 'warning');
      return;
    }
    if (!description.trim()) {
      flashStatus('Add a short description.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ...(initial?.id ? { id: initial.id } : {}),
        name: name.trim(),
        description: description.trim(),
        collectionId: collectionId.trim(),
        tags: parseCsv(tagsText),
        profile: {
          ...(initial?.profile ?? {}),
          ...(lifeStage.trim() ? { lifeStage: lifeStage.trim() } : { lifeStage: undefined }),
          ...(readingExperience.trim() ? { readingExperience: readingExperience.trim() } : { readingExperience: undefined }),
          preferredGenres: parseCsv(preferredGenresText),
          favouriteTopics: parseCsv(favouriteTopicsText),
          motivations: parseCsv(motivationsText),
          expectations: parseCsv(expectationsText),
        },
        traits: {
          ...(initial?.traits ?? {}),
          ...traits,
        },
        behaviour: {
          ...(initial?.behaviour ?? {}),
          readingStyle: readingStyle.trim() || 'steady',
          feedbackStyle: feedbackStyle.trim() || 'informal_direct',
          verbosity,
        },
        reviewGuidance: {
          ...(initial?.reviewGuidance ?? {}),
          ...(behaviourNotes.trim() ? { instruction: behaviourNotes.trim() } : { instruction: undefined }),
        },
      };
      const result = (await window.mmg.workforce.reviewBoardSavePersonality({ personality: payload })) as {
        ok?: boolean;
        message?: string;
      };
      if (!result.ok) {
        flashStatus(result.message ?? 'Could not save personality.', 'warning');
        return;
      }
      flashStatus(isEdit ? 'Personality updated.' : 'Personality created.', 'success');
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog rb-editor-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? 'Edit personality' : 'New personality'}
        data-testid="personality-editor-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{isEdit ? `Edit personality — ${initial?.name}` : 'New personality'}</h2>
          <button
            type="button"
            className="kf-icon-btn"
            title="Close"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        <div className="rb-modal-body">
          <div className="rb-form-grid">
            <label className="rb-field">
              <span>Name</span>
              <input
                className="rb-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Pragmatic Ops Manager"
                maxLength={80}
              />
            </label>
            <label className="rb-field">
              <span>Collection</span>
              <select
                className="rb-select"
                value={collectionId}
                onChange={(e) => setCollectionId(e.target.value)}
              >
                <option value="">Custom (no collection)</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="rb-field">
            <span>Description</span>
            <textarea
              className="rb-textarea"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Who this simulated reader is and what they care about."
              maxLength={600}
            />
          </label>

          <label className="rb-field">
            <span>Tags (comma-separated)</span>
            <input
              className="rb-input"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="e.g. technical, sceptical, b2b"
            />
          </label>

          <div className="rb-form-section">
            <h3>Profile</h3>
            <div className="rb-form-grid">
              <label className="rb-field">
                <span>Role / background</span>
                <input
                  className="rb-input"
                  value={lifeStage}
                  onChange={(e) => setLifeStage(e.target.value)}
                  placeholder="e.g. Mid-career product lead"
                />
              </label>
              <label className="rb-field">
                <span>Reading experience</span>
                <input
                  className="rb-input"
                  value={readingExperience}
                  onChange={(e) => setReadingExperience(e.target.value)}
                  placeholder="e.g. Avid non-fiction reader"
                />
              </label>
              <label className="rb-field">
                <span>Preferred genres (comma-separated)</span>
                <input
                  className="rb-input"
                  value={preferredGenresText}
                  onChange={(e) => setPreferredGenresText(e.target.value)}
                  placeholder="e.g. sci-fi, essays, case studies"
                />
              </label>
              <label className="rb-field">
                <span>Favourite topics (comma-separated)</span>
                <input
                  className="rb-input"
                  value={favouriteTopicsText}
                  onChange={(e) => setFavouriteTopicsText(e.target.value)}
                  placeholder="e.g. systems thinking, design"
                />
              </label>
              <label className="rb-field">
                <span>Motivations (comma-separated)</span>
                <input
                  className="rb-input"
                  value={motivationsText}
                  onChange={(e) => setMotivationsText(e.target.value)}
                  placeholder="e.g. practical takeaways, clear evidence"
                />
              </label>
              <label className="rb-field">
                <span>Expectations (comma-separated)</span>
                <input
                  className="rb-input"
                  value={expectationsText}
                  onChange={(e) => setExpectationsText(e.target.value)}
                  placeholder="e.g. concrete examples, no fluff"
                />
              </label>
            </div>
          </div>

          <div className="rb-form-section">
            <h3>Traits (0–1)</h3>
            <div className="rb-trait-grid">
              {KEY_TRAITS.map(({ key, label }) => {
                const value = traits[key] ?? 0.55;
                return (
                  <label key={key} className="rb-trait-row">
                    <span className="rb-trait-label">
                      <span>{label}</span>
                      <span className="muted">{value.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      className="rb-range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={value}
                      onChange={(e) => setTraits((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="rb-form-section">
            <h3>Behaviour &amp; notes</h3>
            <div className="rb-form-grid rb-form-grid--3">
              <label className="rb-field">
                <span>Reading style</span>
                <input
                  className="rb-input"
                  value={readingStyle}
                  onChange={(e) => setReadingStyle(e.target.value)}
                  placeholder="steady"
                />
              </label>
              <label className="rb-field">
                <span>Feedback style</span>
                <input
                  className="rb-input"
                  value={feedbackStyle}
                  onChange={(e) => setFeedbackStyle(e.target.value)}
                  placeholder="informal_direct"
                />
              </label>
              <label className="rb-field">
                <span>Verbosity</span>
                <select
                  className="rb-select"
                  value={verbosity}
                  onChange={(e) => setVerbosity(e.target.value as 'brief' | 'moderate' | 'elaborate')}
                >
                  <option value="brief">Brief</option>
                  <option value="moderate">Moderate</option>
                  <option value="elaborate">Elaborate</option>
                </select>
              </label>
            </div>
            <label className="rb-field">
              <span>Behaviour notes / guidance</span>
              <textarea
                className="rb-textarea"
                rows={3}
                value={behaviourNotes}
                onChange={(e) => setBehaviourNotes(e.target.value)}
                placeholder="Optional prompting notes on what this reader notices or how they respond."
                maxLength={800}
              />
            </label>
          </div>
        </div>

        <div className="rb-modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={saving || !name.trim() || !description.trim()}
            onClick={() => void handleSave()}
          >
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create personality'}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function HatEditorModal({
  initial,
  categories,
  onClose,
  onSaved,
}: {
  initial: HatItem | null;
  categories?: Record<string, string>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = Boolean(initial);
  const categoryMap = categories && Object.keys(categories).length ? categories : DEFAULT_CATEGORIES;
  const [mode, setMode] = useState<'structured' | 'quick'>('structured');

  // Structured fields
  const [name, setName] = useState(initial?.name ?? '');
  const [kind, setKind] = useState<'reader' | 'specialist'>(initial?.kind === 'specialist' ? 'specialist' : 'reader');
  const [category, setCategory] = useState(initial?.category ?? 'custom');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [perspective, setPerspective] = useState(initial?.perspective ?? '');
  const [anyFamily, setAnyFamily] = useState(!initial?.families || initial.families === 'any');
  const [selectedFamilies, setSelectedFamilies] = useState<string[]>(
    Array.isArray(initial?.families) ? initial.families : [],
  );
  const [readingMode, setReadingMode] = useState<'cold' | 'informed'>(
    initial?.readingMode === 'informed' ? 'informed' : 'cold',
  );
  const [familiarity, setFamiliarity] = useState<'newcomer' | 'some' | 'expert' | 'returning_fan'>(
    (initial?.familiarity as 'newcomer' | 'some' | 'expert' | 'returning_fan') || 'some',
  );

  // Quick natural-language fields
  const [quickDescription, setQuickDescription] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickKind, setQuickKind] = useState<'reader' | 'specialist'>('reader');
  const [quickScope, setQuickScope] = useState<'organisation' | 'temporary'>('organisation');

  const [saving, setSaving] = useState(false);

  const baseline = useMemo(
    () =>
      JSON.stringify({
        mode: 'structured',
        name: initial?.name ?? '',
        kind: initial?.kind === 'specialist' ? 'specialist' : 'reader',
        category: initial?.category ?? 'custom',
        description: initial?.description ?? '',
        perspective: initial?.perspective ?? '',
        anyFamily: !initial?.families || initial.families === 'any',
        selectedFamilies: Array.isArray(initial?.families) ? initial.families : [],
        readingMode: initial?.readingMode === 'informed' ? 'informed' : 'cold',
        familiarity: (initial?.familiarity as string) || 'some',
        quickDescription: '',
        quickName: '',
        quickKind: 'reader',
        quickScope: 'organisation',
      }),
    [initial],
  );

  const currentSnapshot = JSON.stringify({
    mode,
    name,
    kind,
    category,
    description,
    perspective,
    anyFamily,
    selectedFamilies,
    readingMode,
    familiarity,
    quickDescription,
    quickName,
    quickKind,
    quickScope,
  });

  const dirty = currentSnapshot !== baseline;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (dirty) {
        flashStatus(blockedDismissMessage(), 'warning');
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dirty, onClose]);

  const toggleFamily = (family: string) => {
    setAnyFamily(false);
    setSelectedFamilies((prev) =>
      prev.includes(family) ? prev.filter((item) => item !== family) : [...prev, family],
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (!isEdit && mode === 'quick') {
        if (!quickDescription.trim()) {
          flashStatus('Describe the reader first.', 'warning');
          return;
        }
        const result = (await window.mmg.workforce.reviewBoardCreateHat({
          description: quickDescription.trim(),
          ...(quickName.trim() ? { name: quickName.trim() } : {}),
          kind: quickKind,
          scope: quickScope,
          save: true,
        })) as { ok?: boolean; message?: string };
        if (!result.ok) {
          flashStatus(result.message ?? 'Could not create hat.', 'warning');
          return;
        }
        flashStatus('Hat created from description.', 'success');
        await onSaved();
        onClose();
        return;
      }

      if (!name.trim()) {
        flashStatus('Give the hat a name.', 'warning');
        return;
      }
      if (perspective.trim().length < 20) {
        flashStatus('Perspective needs at least 20 characters (one full sentence).', 'warning');
        return;
      }
      const families: string[] | 'any' = anyFamily || selectedFamilies.length === 0 ? 'any' : selectedFamilies;
      const hatPayload: Record<string, unknown> = {
        ...(initial ?? {}),
        ...(initial?.id ? { id: initial.id } : {}),
        name: name.trim(),
        kind,
        category,
        description: description.trim() || perspective.trim().slice(0, 140),
        perspective: perspective.trim(),
        families,
        readingMode,
        familiarity,
      };
      const result = (await window.mmg.workforce.reviewBoardSaveHat({ hat: hatPayload })) as {
        ok?: boolean;
        message?: string;
      };
      if (!result.ok) {
        flashStatus(result.message ?? 'Could not save hat.', 'warning');
        return;
      }
      flashStatus(isEdit ? 'Hat updated.' : 'Hat created.', 'success');
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const perspectiveLen = perspective.trim().length;

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog rb-editor-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? 'Edit hat' : 'New hat'}
        data-testid="hat-editor-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{isEdit ? `Edit hat — ${initial?.name}` : 'New hat'}</h2>
          <button
            type="button"
            className="kf-icon-btn"
            title="Close"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        {!isEdit ? (
          <div className="kf-subnav" role="tablist" aria-label="Hat creation mode" style={{ marginBottom: 12 }}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'structured'}
              className={`folio-mode-tab${mode === 'structured' ? ' is-active' : ''}`}
              onClick={() => setMode('structured')}
            >
              <span>Structured</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'quick'}
              className={`folio-mode-tab${mode === 'quick' ? ' is-active' : ''}`}
              onClick={() => setMode('quick')}
            >
              <Sparkles size={13} />
              <span>From description</span>
            </button>
          </div>
        ) : null}

        <div className="rb-modal-body">
          {!isEdit && mode === 'quick' ? (
            <>
              <label className="rb-field">
                <span>Natural-language description</span>
                <textarea
                  className="rb-textarea"
                  rows={4}
                  value={quickDescription}
                  onChange={(e) => setQuickDescription(e.target.value)}
                  placeholder="e.g. A 35-year-old software developer who enjoys hard science fiction, dislikes unexplained mysticism, and has never encountered this world."
                />
              </label>
              <div className="rb-form-grid rb-form-grid--3">
                <label className="rb-field">
                  <span>Optional name</span>
                  <input
                    className="rb-input"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    placeholder="Auto-derived if blank"
                  />
                </label>
                <label className="rb-field">
                  <span>Kind</span>
                  <select
                    className="rb-select"
                    value={quickKind}
                    onChange={(e) => setQuickKind(e.target.value as 'reader' | 'specialist')}
                  >
                    <option value="reader">Reader</option>
                    <option value="specialist">Specialist</option>
                  </select>
                </label>
                <label className="rb-field">
                  <span>Scope</span>
                  <select
                    className="rb-select"
                    value={quickScope}
                    onChange={(e) => setQuickScope(e.target.value as 'organisation' | 'temporary')}
                  >
                    <option value="organisation">Organisation</option>
                    <option value="temporary">Temporary</option>
                  </select>
                </label>
              </div>
            </>
          ) : (
            <>
              <div className="rb-form-grid rb-form-grid--3">
                <label className="rb-field">
                  <span>Name</span>
                  <input
                    className="rb-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Technical Fact-Checker"
                  />
                </label>
                <label className="rb-field">
                  <span>Kind</span>
                  <select
                    className="rb-select"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as 'reader' | 'specialist')}
                  >
                    <option value="reader">Reader</option>
                    <option value="specialist">Specialist</option>
                  </select>
                </label>
                <label className="rb-field">
                  <span>Category</span>
                  <select
                    className="rb-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {Object.entries(categoryMap).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="rb-field">
                <span>Description</span>
                <input
                  className="rb-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short summary of this role hat"
                />
              </label>

              <label className="rb-field">
                <span className="rb-field-label-row">
                  <span>Perspective (first-person framing, min 20 chars)</span>
                  <span className={perspectiveLen < 20 ? 'rb-char-warn' : 'muted'}>
                    {perspectiveLen} / 20+
                  </span>
                </span>
                <textarea
                  className="rb-textarea"
                  rows={3}
                  value={perspective}
                  onChange={(e) => setPerspective(e.target.value)}
                  placeholder="I am reading this to verify every technical claim and flag unsupported leaps."
                />
              </label>

              <div className="rb-form-grid">
                <label className="rb-field">
                  <span>Reading mode</span>
                  <select
                    className="rb-select"
                    value={readingMode}
                    onChange={(e) => setReadingMode(e.target.value as 'cold' | 'informed')}
                  >
                    <option value="cold">Cold (submitted text only)</option>
                    <option value="informed">Informed (may use supplied context)</option>
                  </select>
                </label>
                <label className="rb-field">
                  <span>Familiarity</span>
                  <select
                    className="rb-select"
                    value={familiarity}
                    onChange={(e) => setFamiliarity(e.target.value as typeof familiarity)}
                  >
                    <option value="newcomer">Newcomer</option>
                    <option value="some">Some familiarity</option>
                    <option value="expert">Expert</option>
                    <option value="returning_fan">Returning fan</option>
                  </select>
                </label>
              </div>

              <div className="rb-field">
                <span>Rubric families</span>
                <div className="rb-filter-strip" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className={`rb-filter-chip${anyFamily ? ' is-active' : ''}`}
                    onClick={() => {
                      setAnyFamily(true);
                      setSelectedFamilies([]);
                    }}
                  >
                    Any family
                  </button>
                  {RUBRIC_FAMILIES.map((family) => {
                    const active = !anyFamily && selectedFamilies.includes(family);
                    return (
                      <button
                        key={family}
                        type="button"
                        className={`rb-filter-chip${active ? ' is-active' : ''}`}
                        onClick={() => toggleFamily(family)}
                      >
                        {family}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="rb-modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={
              saving ||
              (!isEdit && mode === 'quick'
                ? !quickDescription.trim()
                : !name.trim() || perspectiveLen < 20)
            }
            onClick={() => void handleSave()}
          >
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create hat'}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function DeleteConfirmModal({
  kind,
  name,
  busy,
  onCancel,
  onConfirm,
}: {
  kind: 'personality' | 'hat';
  name: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  return (
    <ModalBackdrop onClose={onCancel} allowBackdropDismiss={!busy}>
      <div
        className="modal-dialog rb-confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Delete ${kind}`}
        data-testid="rb-delete-confirm-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>Delete {kind}?</h2>
          <button
            type="button"
            className="kf-icon-btn"
            title="Close"
            aria-label="Close"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={15} />
          </button>
        </div>
        <p style={{ margin: '0 0 12px' }}>
          Remove <strong>{name}</strong> from this library?
        </p>
        <p className="muted" style={{ margin: '0 0 16px', fontSize: 12.5 }}>
          Custom {kind === 'personality' ? 'personalities' : 'hats'} are removed from the library registry.
          Built-in catalogue entries are archived as a library override without modifying the bundled catalogue.
        </p>
        <div className="rb-modal-footer">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
