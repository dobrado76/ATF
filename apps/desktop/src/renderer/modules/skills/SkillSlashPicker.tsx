import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { BookOpen, Plus, Sparkles, Store } from 'lucide-react';
import {
  activeSlashSkillQuery,
  buildSkillSlashPickerRows,
  replaceActiveSlashSkill,
  type SkillSlashPickerRow,
} from '@mmg/domain/workforce/workbench';
import { flashStatus } from '../../state/statusBar';
import { isPhoneLocation } from '../../phone/phoneLocation';
import { skillWikiHref, skillsBankHref } from './skillRoutes';

type SkillRecordLike = {
  id: string;
  title?: string;
  description?: string;
  status: 'active' | 'retired' | string;
  enabled?: boolean;
};

type SkillSlashPickerProps = {
  draft: string;
  onDraft: (next: string) => void;
  employeeId?: string;
  /** When true (employee chat), mark assigned vs not; injection still gated server-side. */
  markAssignments?: boolean;
  /** Owner/Jarvis: show full bank; employee chat still lists bank with not-assigned badges. */
  className?: string;
};

function fallbackNavigate(to: string): void {
  if (typeof window === 'undefined') return;
  window.history.pushState({}, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Public entry — safe outside a Router (Phone/Desktop unit tests). */
export function SkillSlashPicker(props: SkillSlashPickerProps) {
  const inRouter = useInRouterContext();
  if (!inRouter) {
    return <SkillSlashPickerView {...props} navigate={fallbackNavigate} />;
  }
  return <SkillSlashPickerRouted {...props} />;
}

function SkillSlashPickerRouted(props: SkillSlashPickerProps) {
  const navigate = useNavigate();
  return <SkillSlashPickerView {...props} navigate={navigate} />;
}

function SkillSlashPickerView({
  draft,
  onDraft,
  employeeId,
  markAssignments = true,
  className,
  navigate,
}: SkillSlashPickerProps & { navigate: (to: string) => void }) {
  const active = useMemo(() => activeSlashSkillQuery(draft), [draft]);
  const [rows, setRows] = useState<SkillSlashPickerRow[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!active) {
      setRows([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        // skills.list() also runs a one-shot wiki backfill for older libraries.
        const listed = await window.mmg.skills.list();
        if (!listed.ok || cancelled) return;
        const skills = (listed.skills as SkillRecordLike[]) ?? [];
        let assignedIds: string[] = [];
        if (markAssignments && employeeId) {
          const effective = await window.mmg.skills.effective({ employeeId });
          if (effective.ok) {
            assignedIds = ((effective.skills as Array<{ skillId?: string }>) ?? [])
              .map((item) => item.skillId)
              .filter((id): id is string => Boolean(id));
          }
        }
        if (cancelled) return;
        const next = buildSkillSlashPickerRows({
          skills: skills.map((skill) => ({
            id: skill.id,
            title: skill.title,
            description: skill.description,
            status: skill.status === 'retired' ? 'retired' : 'active',
            enabled: skill.enabled,
          })),
          assignedSkillIds: assignedIds,
          query: active.query,
        });
        setRows(next);
        setActiveIndex(0);
      } catch {
        if (!cancelled) setRows([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, employeeId, markAssignments]);

  if (!active) return null;

  const pick = (row: SkillSlashPickerRow) => {
    onDraft(replaceActiveSlashSkill(draft, row.id));
  };

  const openDocs = (row: SkillSlashPickerRow, event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    navigate(skillWikiHref(row.wikiPath));
  };

  const openBank = (tab: 'discover' | 'installed') => {
    if (isPhoneLocation() && tab === 'discover') {
      flashStatus('Install skills from Skills on the desktop (Discover / inbox).', 'info');
      return;
    }
    navigate(skillsBankHref(tab));
  };

  return (
    <div
      className={`skill-slash-picker${className ? ` ${className}` : ''}`}
      role="listbox"
      aria-label="Skill slash commands"
      data-testid="skill-slash-picker"
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setActiveIndex((i) => Math.min(i + 1, Math.max(0, rows.length - 1)));
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          setActiveIndex((i) => Math.max(i - 1, 0));
        } else if (event.key === 'Enter' && rows[activeIndex]) {
          event.preventDefault();
          pick(rows[activeIndex]!);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          onDraft(draft.slice(0, active.start));
        }
      }}
    >
      <div className="skill-slash-picker-head">
        <span className="skill-slash-picker-title">
          <Sparkles size={14} aria-hidden /> Skills
        </span>
        <div className="skill-slash-picker-actions">
          <button
            type="button"
            className="kf-icon-btn"
            title="Open Skills Discover"
            aria-label="Open Skills Discover"
            onClick={() => openBank('discover')}
          >
            <Store size={14} aria-hidden />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Open Skills Installed"
            aria-label="Open Skills Installed"
            onClick={() => openBank('installed')}
          >
            <Plus size={14} aria-hidden />
          </button>
        </div>
      </div>
      {loading && rows.length === 0 ? (
        <p className="skill-slash-picker-empty">Loading skills…</p>
      ) : null}
      {!loading && rows.length === 0 ? (
        <p className="skill-slash-picker-empty">No matching skills. Add packages from Discover.</p>
      ) : null}
      <ul className="skill-slash-picker-list">
        {rows.map((row, index) => (
          <li key={row.id}>
            <button
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              className={`skill-slash-picker-row${index === activeIndex ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => pick(row)}
            >
              <span className="skill-slash-picker-row-main">
                <strong>/{row.id}</strong>
                <small>{row.title}</small>
                {markAssignments && employeeId ? (
                  <span className={`kf-badge-icon${row.assigned ? ' is-success' : ' is-warn'}`} title={row.assigned ? 'Assigned to this employee' : 'Not assigned to this employee'}>
                    {row.assigned ? 'Assigned' : 'Not assigned'}
                  </span>
                ) : null}
              </span>
              <span
                className="kf-icon-btn"
                role="button"
                tabIndex={0}
                title="Open skill wiki docs"
                aria-label={`Open wiki docs for ${row.id}`}
                onClick={(event) => openDocs(row, event)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    openDocs(row, event as unknown as ReactMouseEvent);
                  }
                }}
              >
                <BookOpen size={14} aria-hidden />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
