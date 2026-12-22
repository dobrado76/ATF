import type { TestCompleteKeywordEdit, TestCompleteProjectRecord, TestCompleteSelection } from '../../../shared/testCompleteContracts';

export function TestCompleteProjectTree({ projects, busy, onOpen, onRun, onEditKeyword }: {
  projects: TestCompleteProjectRecord[];
  busy: boolean;
  onOpen: (name: string) => void;
  onRun: (id: string, selection: TestCompleteSelection) => void;
  onEditKeyword: (edit: TestCompleteKeywordEdit) => void;
}) {
  if (!projects.length) return null;
  return (
    <section aria-label="TestComplete project explorer">
      <h3>Project suites</h3>
      <p>ATF wraps imported projects without creating a TestComplete suite file. Mock runs compile only a restricted subset of JavaScript; unsupported routines are blocked. No source JavaScript executes. Real NX, COM and UIA integration remains untrialled.</p>
      {projects.map((project) => (
        <details key={project.id}>
          <summary>{project.projectName} project</summary>
          <button type="button" disabled={busy} onClick={() => onRun(project.id, { kind: 'project' })}>Run project mock</button>
          <p>{project.source ? `Project source: ${project.source.path} (${project.source.state})` : 'Project source is outside the library; import a library copy for a persistent project link.'}</p>
          {(project.source?.state !== 'current' || project.units.some((unit) => unit.state !== 'current' || unit.sourceState === 'changed' || unit.sourceState === 'missing')) &&
            <p role="status">Project metadata reflects the imported snapshot. Reimport to refresh it.</p>}
          <details><summary>Execution Plan</summary>
            <ul>{project.executionPlan.map((item, index) => (
              <li key={`${item.name}-${index}`}>{item.name}: {item.unit}.{item.routine}{item.missing ? ' — missing routine' : ''}{!item.enabled ? ' — disabled' : ''}</li>
            ))}</ul>
          </details>
          <details><summary>Script ({project.units.length})</summary>
            <ul>{project.units.map((unit) => (
              <li key={unit.imported}>
                <button type="button" className="btn btn-secondary" disabled={busy || unit.state === 'missing'} onClick={() => onOpen(unit.imported)}>
                  {unit.original}
                </button>{unit.state !== 'current' ? ` — copy ${unit.state}` : ''}
                {unit.sourceState !== 'current' ? ` — source ${unit.sourceState}` : ''}
                <ul>{(project.routines[unit.unitName ?? unit.original.replace(/\.js$/i, '')] ?? []).map((routine) => (
                  <li key={routine}>{routine}{' '}
                    <button type="button" disabled={busy} onClick={() => onRun(project.id, {
                      kind: 'routine', unit: unit.unitName ?? unit.original.replace(/\.js$/i, ''), routine,
                    })}>Run mock</button>
                  </li>
                ))}</ul>
              </li>
            ))}</ul>
          </details>
          <details><summary>KeywordTests ({project.keywords.length})</summary>
            <p>Changes to RunScript targets are saved as ATF library overrides; the original TestComplete files remain unchanged.</p>
            <ul>{project.keywords.map((keyword, index) => (
              <li key={`${keyword.name}-${index}`}><details><summary>{keyword.name}</summary>
                {!keyword.operations.length && <p>No operations.</p>}
                <ol>{keyword.operations.map((operation, operationIndex) => {
                  const targets = Object.entries(project.routines).flatMap(([unit, routines]) =>
                    routines.map((routine) => ({ unit, routine })));
                  const overridden = project.keywordOverrides?.some((entry) => entry.name === keyword.name && entry.index === operationIndex);
                  const original = project.sourceKeywords?.find((item) => item.name === keyword.name)?.operations[operationIndex];
                  const edit = (target: { unit: string; routine: string } | null) => onEditKeyword({
                    projectId: project.id, name: keyword.name, index: operationIndex,
                    expectedUnit: operation.unit, expectedRoutine: operation.routine, target,
                  });
                  return <li key={operationIndex}>
                    {operation.kind} {operation.unit}.{operation.routine}
                    {operation.missing ? ' (blocked: missing routine)' : operation.kind === 'unsupported' ? ' (blocked: unsupported operation)' : ''}
                    {overridden && ` — ATF override (original ${original?.unit}.${original?.routine}${original?.missing ? ' missing' : ''})`}
                    {operation.kind === 'run-script' && <>
                      {' '}<select aria-label={`Change ${keyword.name} step ${operationIndex + 1} target`} value="" disabled={busy}
                        onChange={(event) => {
                          const target = targets[Number(event.target.value)];
                          if (event.target.value !== '' && target) edit(target);
                        }}>
                        <option value="">Change target…</option>
                        {targets.map((target, targetIndex) => <option key={`${target.unit}.${target.routine}`} value={targetIndex}>
                          {target.unit}.{target.routine}
                        </option>)}
                      </select>
                      {overridden && <button type="button" disabled={busy} onClick={() => edit(null)}>Use original target</button>}
                    </>}
                  </li>;
                })}</ol>
                <button type="button" disabled={busy} onClick={() => onRun(project.id, { kind: 'keyword', name: keyword.name })}>Run keyword mock</button>
              </details></li>
            ))}</ul>
          </details>
          <details><summary>NameMapping ({project.mappedObjectCount})</summary>
            <ul>{project.mappedObjects.map((item) => (
              <li key={item.path}>{item.path}: {Object.entries(item.properties).map(([name, value]) => `${name}=${value}`).join(', ')}</li>
            ))}</ul>
          </details>
          <details><summary>Events ({project.events.length})</summary>
            <ul>{project.events.map((event, index) => <li key={`${event.name}-${index}`}>{event.name}: {event.handler}</li>)}</ul>
          </details>
          <details><summary>TestedApps ({project.testedApps.length})</summary>
            <p>Read-only project metadata; these applications are not launched by mock runs.</p>
            {project.testedAppsState === 'live' && <p>Live source metadata is not part of this older import snapshot; reimport to snapshot it.</p>}
            {project.testedAppsState === 'changed' && <p role="status">TestedApps source changed; reimport to refresh the snapshot.</p>}
            {project.testedAppsState === 'unavailable' && <p role="status">TestedApps unavailable: {project.testedAppsIssue}</p>}
            <ul>{project.testedApps.map((app, index) => <li key={`${app.name}-${index}`}>
              {app.name || '(unnamed)'}: {app.enabled ? 'enabled' : 'disabled'}, mode {app.runMode || 'unknown'},
              executable {app.executableName || 'unspecified'}, directory {app.executableDirectory || 'unspecified'}
            </li>)}</ul>
          </details>
          <details><summary>Stores</summary><p>Stores are not imported.</p></details>
        </details>
      ))}
    </section>
  );
}
