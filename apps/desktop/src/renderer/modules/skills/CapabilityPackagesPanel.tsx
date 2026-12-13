import { useEffect, useState } from 'react';
import type {
  CapabilityPackageManifest,
  PackageInstallPlan,
  PackageInstallRecord,
  PackageReadinessReport,
} from '@mmg/domain/workforce';
import { flashStatus } from '../../state/statusBar';

const words = (value: string) => value.replaceAll('_', ' ');

export function CapabilityPackagesPanel() {
  const [packages, setPackages] = useState<CapabilityPackageManifest[]>([]);
  const [installs, setInstalls] = useState<PackageInstallRecord[]>([]);
  const [selected, setSelected] = useState('');
  const [plan, setPlan] = useState<PackageInstallPlan | null>(null);
  const [readiness, setReadiness] = useState<PackageReadinessReport | null>(null);
  const [workflowText, setWorkflowText] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.capabilityPackagesList() as {
      ok: boolean;
      packages?: CapabilityPackageManifest[];
      installs?: PackageInstallRecord[];
      message?: string;
    };
    if (result.ok) {
      setPackages(result.packages ?? []);
      setInstalls(result.installs ?? []);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const current = packages.find((item) => item.id === selected || item.slug === selected) ?? packages[0];
  const install = current
    ? installs.find((item) => item.packageId === current.id || item.slug === current.slug)
    : undefined;

  const visible = packages.filter((item) => {
    if (!query.trim()) return true;
    const hay = `${item.title} ${item.summary} ${item.category} ${item.slug}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const inspect = async (packageId: string) => {
    setSelected(packageId);
    setWorkflowText('');
    await load();
    const result = await window.mmg.workforce.capabilityPackagesInspect({ packageId }) as {
      ok: boolean;
      plan?: PackageInstallPlan;
      message?: string;
    };
    if (result.ok) setPlan(result.plan ?? null);
    const ready = await window.mmg.workforce.capabilityPackagesReadiness({ packageId }) as {
      ok: boolean;
      report?: PackageReadinessReport;
    };
    if (ready.ok) setReadiness(ready.report ?? null);
  };

  useEffect(() => {
    if (current) void inspect(current.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  return (
    <section className="panel panel-titled" data-testid="capability-packages">
      <div className="panel-titlebar">
        <h2>Capability packages</h2>
        <span className="topbar-meta">{installs.length} installed · {packages.length} available</span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          A skill teaches a procedure. A capability package equips the organisation for an outcome class.
          Install is staged and explicit — no scripts, permissions, employees or paid subscriptions are created automatically.
        </p>

        <div className="attention-actions">
          <input
            style={{ flex: 1 }}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search packages…"
            data-testid="capability-package-search"
          />
        </div>

        <div className="attention-layout">
          <ul className="attention-list" data-testid="capability-package-list">
            {visible.map((item) => {
              const isInstalled = installs.some((row) => row.packageId === item.id || row.slug === item.slug);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`attention-row${current?.id === item.id ? ' is-active' : ''}`}
                    data-testid="capability-package-item"
                    data-slug={item.slug}
                    data-installed={isInstalled ? 'true' : 'false'}
                    onClick={() => void inspect(item.id)}
                  >
                    <span className={`work-chip ${isInstalled ? 'is-good' : ''}`}>{isInstalled ? 'installed' : item.trust}</span>
                    <span className="attention-row-body">
                      <strong>{item.title}</strong>
                      <span className="topbar-meta">{item.version} · {item.category} · {item.summary}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {current ? (
            <article className="attention-detail" data-testid="capability-package-detail" data-slug={current.slug}>
              <header>
                <h3>{current.title}</h3>
                <p className="topbar-meta">{current.version} · {current.trust} · est. validation ${current.estimatedValidationCostUsd}</p>
              </header>
              <p>{current.purpose}</p>

              <section>
                <h4>Dependencies</h4>
                <ul data-testid="capability-package-deps">
                  {current.skills.map((skill) => <li key={skill.id}>Skill {skill.id}{skill.optional ? ' (optional)' : ''}</li>)}
                  {current.capabilities.map((cap) => <li key={cap.capabilityId}>Capability {cap.capabilityId} ({cap.role})</li>)}
                  {current.tools.map((tool) => <li key={tool.id}>Tool {tool.id} ({tool.kind})</li>)}
                </ul>
              </section>

              <section>
                <h4>Recommended roles</h4>
                <ul data-testid="capability-package-roles">
                  {current.roles.map((role) => (
                    <li key={role.key}>
                      {role.title}{role.templateKey ? ` → ${role.templateKey}` : ''}
                      {plan?.roleMappings.find((item) => item.roleKey === role.key)?.employeeId
                        ? ` · mapped ${plan.roleMappings.find((item) => item.roleKey === role.key)?.employeeId}`
                        : ' · unmapped'}
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h4>Workflow templates</h4>
                <ul data-testid="capability-package-workflows">
                  {current.workflows.map((workflow) => (
                    <li key={workflow.id}>
                      {workflow.title}
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        data-testid="capability-package-materialise"
                        onClick={() => void run(async () => {
                          const result = await window.mmg.workforce.capabilityPackagesMaterialiseWorkflow({
                            packageId: current.id,
                            workflowId: workflow.id,
                          }) as { ok: boolean; request?: string; message?: string; notes?: string[] };
                          if (result.ok) {
                            setWorkflowText([result.request, ...(result.notes ?? [])].filter(Boolean).join('\n'));
                          }
                          return result;
                        })}
                      >
                        Prepare for Work Engine
                      </button>
                    </li>
                  ))}
                </ul>
                {workflowText ? <pre className="assumption-advisor" data-testid="capability-package-workflow-preview">{workflowText}</pre> : null}
              </section>

              {readiness ? (
                <section data-testid="capability-package-readiness">
                  <h4>Readiness</h4>
                  <p className="page-sub">{readiness.ready ? 'Ready enough to try validation.' : 'Not ready to execute yet.'} {readiness.scoreNote}</p>
                  <ul>
                    {readiness.remediations.slice(0, 8).map((line) => <li key={line}>{line}</li>)}
                  </ul>
                  {plan ? (
                    <p className="page-sub" data-testid="capability-package-will-not">
                      {plan.willNotAuto.join(' ')}
                    </p>
                  ) : null}
                </section>
              ) : null}

              <div className="attention-actions">
                {!install ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    data-testid="capability-package-install"
                    onClick={() => void run(() => window.mmg.workforce.capabilityPackagesInstall({
                      packageId: current.id,
                      approve: true,
                      ...(plan?.roleMappings ? { roleMappings: plan.roleMappings } : {}),
                    }))}
                  >
                    Approve install
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      data-testid="capability-package-reassess"
                      onClick={() => void inspect(current.id)}
                    >
                      Reassess readiness
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      data-testid="capability-package-uninstall"
                      onClick={() => void run(() => window.mmg.workforce.capabilityPackagesUninstall({
                        packageId: current.id,
                        confirm: true,
                      }))}
                    >
                      Uninstall
                    </button>
                    {current.permissions[0] ? (
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        data-testid="capability-package-grant"
                        onClick={() => void run(() => window.mmg.workforce.capabilityPackagesGrantPermission({
                          packageId: current.id,
                          permissionId: current.permissions[0]!.id,
                          approve: true,
                        }))}
                      >
                        Grant {words(current.permissions[0].id)}
                      </button>
                    ) : null}
                  </>
                )}
              </div>
              {install ? (
                <p className="topbar-meta" data-testid="capability-package-install-status">
                  Status {words(install.status)} · skills {install.skillRefs.join(', ') || 'none'} · permissions {install.grantedPermissionIds.length}
                </p>
              ) : null}
            </article>
          ) : null}
        </div>
      </div>
    </section>
  );
}
