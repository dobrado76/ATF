import { useEffect, useMemo, useRef, useState } from 'react';
import { Terminal } from 'lucide-react';
import { useDebugLog, type LogLevel } from '../state/debugLog';

const LEVELS: Array<{ id: LogLevel | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'error', label: 'Errors' },
  { id: 'warn', label: 'Warnings' },
  { id: 'info', label: 'Info' },
  { id: 'log', label: 'Logs' },
];

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString(undefined, { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

export function DebugConsole() {
  const entries = useDebugLog((s) => s.entries);
  const errorCount = useDebugLog((s) => s.errorCount);
  const clear = useDebugLog((s) => s.clear);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<LogLevel | 'all'>('all');
  const [query, setQuery] = useState('');
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+` (backquote) toggles the console.
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (filter !== 'all' && e.level !== filter) return false;
      if (q && !e.message.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, filter, query]);

  useEffect(() => {
    if (open && autoScroll && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [filtered, open, autoScroll]);

  const copyAll = () => {
    const text = filtered.map((e) => `[${fmtTime(e.ts)}] ${e.source}/${e.level}: ${e.message}`).join('\n');
    void navigator.clipboard?.writeText(text);
  };

  return (
    <>
      <button
        type="button"
        className={`btn icon debug-toggle${errorCount ? ' icon-with-count' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="Console"
        aria-label={errorCount ? `Console (${errorCount})` : 'Console'}
      >
        <Terminal size={15} strokeWidth={1.75} aria-hidden />
        {errorCount ? <span className="btn-count">{errorCount}</span> : null}
      </button>

      {open ? (
        <div className="debug-console">
          <div className="debug-console-header">
            <strong>Debug Console</strong>
            <div className="toolbar" style={{ marginBottom: 0, gap: 6 }}>
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={`btn${filter === l.id ? ' primary' : ''}`}
                  onClick={() => setFilter(l.id)}
                >
                  {l.label}
                </button>
              ))}
              <input
                placeholder="Filter…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ minWidth: 160 }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />
                Auto-scroll
              </label>
              <button type="button" className="btn" onClick={copyAll}>
                Copy
              </button>
              <button type="button" className="btn" onClick={() => clear()}>
                Clear
              </button>
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
          </div>
          <div className="debug-console-body" ref={bodyRef}>
            {filtered.length === 0 ? (
              <div className="empty">No log entries.</div>
            ) : (
              filtered.map((e) => (
                <div key={e.id} className={`debug-line level-${e.level}`}>
                  <span className="debug-ts">{fmtTime(e.ts)}</span>
                  <span className={`debug-badge src-${e.source}`}>{e.source}</span>
                  <span className={`debug-badge lvl-${e.level}`}>{e.level}</span>
                  <span className="debug-msg">{e.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
