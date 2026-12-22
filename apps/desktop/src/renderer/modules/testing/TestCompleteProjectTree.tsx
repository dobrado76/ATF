import type { TestCompleteProjectRecord } from '../../../shared/testCompleteContracts';

export function TestCompleteProjectTree({ projects, busy, onOpen }: {
  projects: TestCompleteProjectRecord[];
  busy: boolean;
  onOpen: (name: string) => void;
}) {
  if (!projects.length) return null;
  return (
    <section aria-label="TestComplete project explorer">
      <h3>Project suites</h3>
      <p>ATF wraps imported projects in a workspace; no TestComplete suite file is created. This explorer does not run TestComplete keywords or provide a TestComplete runtime. Real NX, COM and UIA integration remains untrialled.</p>
      {projects.map((project) => (
        <details key={project.id}>
          <summary>{project.projectName} project</summary>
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
              </li>
            ))}</ul>
          </details>
          <details><summary>KeywordTests ({project.keywords.length})</summary>
            <ul>{project.keywords.map((keyword, index) => (
              <li key={`${keyword.name}-${index}`}>{keyword.name}: {keyword.operations.map((operation) =>
                `${operation.kind} ${operation.unit}.${operation.routine}${operation.missing ? ' (blocked: missing routine)' : operation.kind === 'unsupported' ? ' (blocked: unsupported operation)' : ''}`).join(', ') || 'no operations'}</li>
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
          <details><summary>Stores</summary><p>Stores are not imported.</p></details>
        </details>
      ))}
    </section>
  );
}
