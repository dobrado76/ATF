import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Markdown from 'react-markdown';
import { hasMmg } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Kind = 'portfolio' | 'coverage' | 'gaps' | 'metrics' | 'daily-checks-monthly';
type ViewMode = 'preview' | 'markdown';

type ReportDef = {
  id: Kind;
  label: string;
};

type SavedDailyChecksReport = {
  path: string;
  month: string;
  title: string;
  modifiedAt: string;
};

const REPORTS: ReportDef[] = [
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'coverage', label: 'Coverage' },
  { id: 'gaps', label: 'Gaps & recommendations' },
  { id: 'metrics', label: 'Metrics' },
  { id: 'daily-checks-monthly', label: 'Daily Checks' },
];

function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export function ReportsPage() {
  const location = useLocation();
  const [kind, setKind] = useState<Kind>('portfolio');
  const [month, setMonth] = useState(currentMonthKey);
  const [markdown, setMarkdown] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('preview');
  const [busy, setBusy] = useState(false);
  const [savedDailyChecks, setSavedDailyChecks] = useState<SavedDailyChecksReport[]>([]);
  /** Path of the saved Daily Checks report currently open (null = live generate / other kinds). */
  const [openSavedPath, setOpenSavedPath] = useState<string | null>(null);

  const refreshSaved = useCallback(async () => {
    if (!hasMmg()) {
      setSavedDailyChecks([]);
      return;
    }
    try {
      const rows = await window.mmg.reports.listDailyChecks();
      setSavedDailyChecks(rows);
    } catch {
      setSavedDailyChecks([]);
    }
  }, []);

  useEffect(() => {
    void refreshSaved();
  }, [refreshSaved]);

  useEffect(() => {
    const state = location.state as
      | { kind?: Kind; month?: string; markdown?: string; savedPath?: string }
      | null;
    if (!state?.markdown) return;
    if (state.kind) setKind(state.kind);
    if (state.month) setMonth(state.month);
    setMarkdown(state.markdown);
    setOpenSavedPath(state.savedPath ?? null);
    void refreshSaved();
  }, [location.state, refreshSaved]);

  const generate = async (k: Kind) => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    setBusy(true);
    try {
      if (k === 'daily-checks-monthly') {
        // Daily Checks: select the section and list saved months (unlike Library kinds,
        // which generate on the spot with no saved catalogue).
        setKind(k);
        if (kind !== 'daily-checks-monthly') {
          setMarkdown('');
          setOpenSavedPath(null);
        }
        await refreshSaved();
        return;
      }
      setKind(k);
      setOpenSavedPath(null);
      const result = await window.mmg.reports.generate(k);
      setMarkdown(result.markdown);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openSaved = async (row: SavedDailyChecksReport) => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.reports.read(row.path);
      setKind('daily-checks-monthly');
      setMonth(row.month);
      setMarkdown(result.markdown);
      setOpenSavedPath(row.path);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.reports.save(
        kind === 'daily-checks-monthly' ? { kind, month } : kind,
      );
      flashStatus(
        result.ok ? `Saved to library: ${result.path}` : result.message ?? 'Save failed',
        result.ok ? 'success' : 'error',
      );
      if (result.ok) {
        await refreshSaved();
        if (kind === 'daily-checks-monthly') {
          setOpenSavedPath(result.path ?? null);
          // Refresh preview from what was just written.
          if (result.path) {
            const opened = await window.mmg.reports.read(result.path);
            setMarkdown(opened.markdown);
          }
        }
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Build a fresh Daily Checks report for the selected/current month, then save. */
  const generateAndSaveDailyChecks = async (monthKey = month) => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    setBusy(true);
    setKind('daily-checks-monthly');
    setMonth(monthKey);
    try {
      const request = { kind: 'daily-checks-monthly' as const, month: monthKey };
      const result = await window.mmg.reports.generate(request);
      setMarkdown(result.markdown);
      const saved = await window.mmg.reports.save(request);
      if (saved.ok) {
        setOpenSavedPath(saved.path ?? null);
        flashStatus(`Saved to library: ${saved.path}`, 'success');
        await refreshSaved();
      } else {
        setOpenSavedPath(null);
        flashStatus(saved.message ?? 'Save failed', 'error');
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const dailyChecksSelected = kind === 'daily-checks-monthly';

  return (
    <div>
      <PageTitle hint="Library reports generate on demand. Daily Checks opens saved monthly summaries under reports/daily-checks/; Save to library writes or overwrites the current month.">
        Reports
      </PageTitle>

      <div className="toolbar" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
        {REPORTS.map((k) => (
          <button
            key={k.id}
            type="button"
            className={`btn${kind === k.id ? ' primary' : ''}`}
            disabled={busy}
            title={
              k.id === 'daily-checks-monthly'
                ? 'Show saved Daily Checks monthly reports'
                : undefined
            }
            onClick={() => void generate(k.id)}
          >
            {k.label}
          </button>
        ))}
      </div>

      {dailyChecksSelected ? (
        <div className="toolbar" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
          {savedDailyChecks.length === 0 ? (
            <>
              <span className="muted" style={{ fontSize: 12 }}>
                No saved Daily Checks reports yet.
              </span>
              <button
                type="button"
                className="btn"
                disabled={busy}
                title="Generate and save this month from current tracker data"
                onClick={() => void generateAndSaveDailyChecks(currentMonthKey())}
              >
                Generate {monthLabel(currentMonthKey())}
              </button>
            </>
          ) : (
            savedDailyChecks.map((row) => (
              <button
                key={row.path}
                type="button"
                className={`btn${openSavedPath === row.path ? ' primary' : ''}`}
                disabled={busy}
                title={`Open saved report ${row.path}`}
                onClick={() => void openSaved(row)}
              >
                {monthLabel(row.month)}
              </button>
            ))
          )}
        </div>
      ) : null}

      {markdown ? (
        <div className="toolbar">
          <span style={{ marginLeft: 'auto' }} />
          <div className="btn-group" role="group" aria-label="Report view mode">
            <button
              type="button"
              className={`btn${viewMode === 'preview' ? ' primary' : ''}`}
              onClick={() => setViewMode('preview')}
            >
              Preview
            </button>
            <button
              type="button"
              className={`btn${viewMode === 'markdown' ? ' primary' : ''}`}
              onClick={() => setViewMode('markdown')}
            >
              Markdown
            </button>
          </div>
          <button
            type="button"
            className="btn"
            disabled={busy}
            title={
              kind === 'daily-checks-monthly'
                ? 'Generate from current tracker data and save (overwrites that month)'
                : 'Write this report as a .md file under library reports/'
            }
            onClick={() => {
              if (kind === 'daily-checks-monthly') {
                void generateAndSaveDailyChecks(month || currentMonthKey());
              } else {
                void save();
              }
            }}
          >
            Save to library
          </button>
        </div>
      ) : dailyChecksSelected ? (
        <div className="toolbar">
          <span style={{ marginLeft: 'auto' }} />
          <button
            type="button"
            className="btn"
            disabled={busy}
            title="Generate from current tracker data and save (overwrites that month)"
            onClick={() => void generateAndSaveDailyChecks(month || currentMonthKey())}
          >
            Save to library
          </button>
        </div>
      ) : null}

      {markdown ? (
        <section className="panel report-panel">
          {viewMode === 'preview' ? (
            <div className="markdown report-markdown">
              <Markdown skipHtml>{markdown}</Markdown>
            </div>
          ) : (
            <pre className="report-markdown-source">{markdown}</pre>
          )}
        </section>
      ) : (
        <div className="empty">
          {dailyChecksSelected
            ? 'Open a saved Daily Checks month, or Save to library to create this month.'
            : 'Choose a report type to generate.'}
        </div>
      )}
    </div>
  );
}
