import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { flashStatus } from '../../state/statusBar';

type SkillOption = {
  id: string;
  title?: string;
  description?: string;
  currentVersion?: string;
  status: string;
  enabled?: boolean;
};

type AssignmentRow = {
  skillId: string;
  version: string;
  target: string;
  targetId: string;
  source?: 'position' | 'employee' | 'org_unit';
};

type CompatibilityResult = {
  status: 'compatible' | 'limited' | 'incompatible' | 'unknown';
  summary: string;
};

type CatalogSuggestion = {
  catalogId: string;
  name: string;
  description: string;
  source: string;
  installKind: 'github' | 'clawhub' | 'unavailable';
  installRef?: string;
  alreadyInstalled?: boolean;
  queries?: string[];
};

type Props =
  | {
    mode: 'position';
    positionId: string;
    positionTitle?: string;
    responsibilities?: string[];
    requiredCapabilities?: string[];
  }
  | { mode: 'employee'; employeeId: string; positionId?: string; unitId?: string; providerId?: string };

export function SkillsAssignmentPanel(props: Props) {
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [query, setQuery] = useState('');
  const [direct, setDirect] = useState<AssignmentRow[]>([]);
  const [inherited, setInherited] = useState<AssignmentRow[]>([]);
  const [effective, setEffective] = useState<AssignmentRow[]>([]);
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [compatibility, setCompatibility] = useState<Record<string, CompatibilityResult>>({});
  const [suggestions, setSuggestions] = useState<CatalogSuggestion[]>([]);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const listed = await window.mmg.skills.list();
    if (!listed.ok) {
      flashStatus(listed.message, 'warning');
      return;
    }
    setSkills((listed.skills as SkillOption[]).filter((item) => item.status !== 'retired'));

    const assignmentResult = await window.mmg.skills.assignments();
    if (!assignmentResult.ok) {
      flashStatus(assignmentResult.message, 'warning');
      return;
    }
    const all = assignmentResult.assignments as AssignmentRow[];
    const excluded = (assignmentResult.exclusions as Array<{ skillId: string; targetId: string }>) ?? [];

    if (props.mode === 'position') {
      setDirect(all.filter((item) => item.target === 'position' && item.targetId === props.positionId));
      setInherited([]);
      setEffective([]);
      setExclusions([]);
      return;
    }

    setDirect(all.filter((item) => item.target === 'employee' && item.targetId === props.employeeId));
    setExclusions(excluded.filter((item) => item.targetId === props.employeeId).map((item) => item.skillId));
    const positionDefaults = props.positionId
      ? all.filter((item) => item.target === 'position' && item.targetId === props.positionId)
      : [];
    const unitDefaults = props.unitId
      ? all.filter((item) => item.target === 'org_unit' && item.targetId === props.unitId)
      : [];
    setInherited([...positionDefaults, ...unitDefaults]);
    const resolved = await window.mmg.skills.effective({
      employeeId: props.employeeId,
      positionId: props.positionId,
      unitId: props.unitId,
    });
    if (!resolved.ok) {
      flashStatus(resolved.message, 'warning');
      return;
    }
    setEffective(resolved.skills as AssignmentRow[]);
    if (props.mode === 'employee' && props.providerId) {
      const next: Record<string, CompatibilityResult> = {};
      for (const item of resolved.skills as AssignmentRow[]) {
        const check = await window.mmg.skills.compatibility({
          skillId: item.skillId,
          providerId: props.providerId,
        });
        if (check.ok) next[item.skillId] = check.result as CompatibilityResult;
      }
      setCompatibility(next);
    } else {
      setCompatibility({});
    }
  }, [props]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const available = useMemo(() => {
    const q = query.trim().toLowerCase();
    const assignedIds = new Set(direct.map((item) => item.skillId));
    return skills.filter((skill) => {
      if (assignedIds.has(skill.id)) return false;
      if (!q) return true;
      return `${skill.id} ${skill.title ?? ''} ${skill.description ?? ''}`.toLowerCase().includes(q);
    });
  }, [skills, direct, query]);

  const assign = async (skillId: string) => {
    const skill = skills.find((item) => item.id === skillId);
    if (!skill) return;
    setBusy(true);
    try {
      const result = await window.mmg.skills.assign({
        skillId,
        version: skill.currentVersion ?? '1',
        target: props.mode === 'position' ? 'position' : 'employee',
        targetId: props.mode === 'position' ? props.positionId : props.employeeId,
      });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      flashStatus('Skill assigned.', 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const unassign = async (skillId: string) => {
    setBusy(true);
    try {
      const result = await window.mmg.skills.unassign({
        skillId,
        target: props.mode === 'position' ? 'position' : 'employee',
        targetId: props.mode === 'position' ? props.positionId : props.employeeId,
      });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      flashStatus('Skill assignment removed.', 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const toggleExclude = async (skillId: string, exclude: boolean) => {
    if (props.mode !== 'employee') return;
    setBusy(true);
    try {
      const result = await window.mmg.skills.exclude({
        exclusion: { skillId, target: 'employee', targetId: props.employeeId },
        exclude,
      });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      flashStatus(exclude ? 'Skill excluded for this employee.' : 'Exclusion cleared.', 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const labelFor = (skillId: string) => skills.find((item) => item.id === skillId)?.title ?? skillId;

  const findForPosition = async () => {
    if (props.mode !== 'position') return;
    setBusy(true);
    try {
      const result = await window.mmg.skills.catalogSuggestForPosition({
        title: props.positionTitle ?? props.positionId,
        responsibilities: props.responsibilities,
        requiredCapabilities: props.requiredCapabilities,
      });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      setSuggestions(result.hits as CatalogSuggestion[]);
      flashStatus(`Found ${(result.hits as unknown[]).length} catalog suggestion(s).`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const installSuggestion = async (hit: CatalogSuggestion) => {
    setBusy(true);
    try {
      const result = await window.mmg.skills.catalogInstall({ hit });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      const installed = result.installed as Array<{ id?: string; currentVersion?: string }>;
      const first = installed[0];
      if (first?.id && props.mode === 'position') {
        await window.mmg.skills.assign({
          skillId: first.id,
          version: first.currentVersion ?? '1',
          target: 'position',
          targetId: props.positionId,
        });
      }
      flashStatus('Installed into the bank and assigned to this position.', 'success');
      await reload();
      setSuggestions((current) => current.map((item) => item.catalogId === hit.catalogId
        ? { ...item, alreadyInstalled: true }
        : item));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="skills-assignment-panel">
      <p className="page-sub">
        References the library Skills Bank (<Link to="/skills">open marketplace</Link>). Packages are not copied.
      </p>
      {props.mode === 'position' ? (
        <div className="toolbar" style={{ marginBottom: 8 }}>
          <button type="button" className="btn" disabled={busy} onClick={() => void findForPosition()}>
            Find skills for this position
          </button>
        </div>
      ) : null}
      {suggestions.length ? (
        <div className="skills-assignment-block">
          <h4>Marketplace suggestions</h4>
          <ul className="skills-assignment-list">
            {suggestions.slice(0, 8).map((hit) => (
              <li key={hit.catalogId}>
                <strong>{hit.name}</strong>
                <small>{hit.source}{hit.description ? ` — ${hit.description}` : ''}</small>
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy || hit.installKind === 'unavailable'}
                  onClick={() => void installSuggestion(hit)}
                >
                  {hit.alreadyInstalled ? 'Assign again' : 'Install + assign'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {props.mode === 'employee' ? (
        <div className="skills-assignment-block">
          <h4>Effective</h4>
          {effective.length === 0 ? <p className="page-sub">None yet.</p> : (
            <ul className="skills-assignment-list">
              {effective.map((item) => (
                <li key={`${item.source}:${item.skillId}`}>
                  <strong>{labelFor(item.skillId)}</strong>
                  <small>
                    {item.source === 'position' ? 'inherited' : item.source === 'org_unit' ? 'unit' : 'direct'} · v{item.version}
                    {compatibility[item.skillId] ? ` · ${compatibility[item.skillId]!.status}` : ''}
                  </small>
                  {compatibility[item.skillId] ? <small>{compatibility[item.skillId]!.summary}</small> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="skills-assignment-block">
        <h4>{props.mode === 'position' ? 'Default skills' : 'Direct assignments'}</h4>
        {direct.length === 0 ? <p className="page-sub">None.</p> : (
          <ul className="skills-assignment-list">
            {direct.map((item) => (
              <li key={item.skillId}>
                <strong>{labelFor(item.skillId)}</strong>
                <small>v{item.version}</small>
                <button type="button" className="btn" disabled={busy} onClick={() => void unassign(item.skillId)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {props.mode === 'employee' ? (
        <div className="skills-assignment-block">
          <h4>Excluded (block inheritance)</h4>
          {exclusions.length === 0 ? <p className="page-sub">None.</p> : (
            <ul className="skills-assignment-list">
              {exclusions.map((skillId) => (
                <li key={skillId}>
                  <strong>{labelFor(skillId)}</strong>
                  <button type="button" className="btn" disabled={busy} onClick={() => void toggleExclude(skillId, false)}>Clear</button>
                </li>
              ))}
            </ul>
          )}
          {inherited.map((item) => (
            exclusions.includes(item.skillId) ? null : (
              <button
                key={`exclude-${item.skillId}`}
                type="button"
                className="btn"
                disabled={busy}
                style={{ marginRight: 6, marginBottom: 6 }}
                onClick={() => void toggleExclude(item.skillId, true)}
              >
                Exclude {labelFor(item.skillId)}
              </button>
            )
          ))}
        </div>
      ) : null}

      <div className="skills-assignment-block">
        <h4>Add from bank</h4>
        <input
          type="search"
          placeholder="Search skills"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          style={{ width: '100%', marginBottom: 8 }}
        />
        {available.length === 0 ? <p className="page-sub">No matching skills.</p> : (
          <ul className="skills-assignment-list">
            {available.slice(0, 12).map((skill) => (
              <li key={skill.id}>
                <strong>{skill.title ?? skill.id}</strong>
                <small>{skill.description || skill.id}</small>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void assign(skill.id)}>Assign</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
