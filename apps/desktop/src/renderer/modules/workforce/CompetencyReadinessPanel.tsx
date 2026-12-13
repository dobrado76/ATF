import { useEffect, useState } from 'react';
import type {
  EmployeeCompetencyPassport,
  MissionReadinessAssessment,
} from '@mmg/domain/workforce';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function CompetencyReadinessPanel() {
  const [passports, setPassports] = useState<EmployeeCompetencyPassport[]>([]);
  const [assessments, setAssessments] = useState<MissionReadinessAssessment[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [objective, setObjective] = useState(
    'Produce a five-minute documentary about Functional Agency with illustrations, narration and subtitles.',
  );
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState<MissionReadinessAssessment | null>(null);

  const load = async () => {
    const result = (await window.mmg.workforce.competencyReadinessOverview()) as {
      ok: boolean;
      passports?: EmployeeCompetencyPassport[];
      assessments?: MissionReadinessAssessment[];
    };
    if (!result.ok) return;
    setPassports(result.passports ?? []);
    setAssessments(result.assessments ?? []);
    if (!selectedId && result.passports?.[0]) setSelectedId(result.passports[0].employeeId);
    if (!latest && result.assessments?.[0]) setLatest(result.assessments[0]);
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const selected = passports.find((p) => p.employeeId === selectedId) ?? passports[0] ?? null;

  return (
    <section className="panel panel-titled" data-testid="competency-readiness">
      <div className="panel-titlebar">
        <h2>Competency & Mission Readiness</h2>
        <span className="topbar-meta">
          {passports.length} passport(s) · {assessments.length} assessment(s)
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Declared ≠ demonstrated ≠ available ≠ authorised. Passports project Capability Graph, skills,
          authority and evidence. Mission readiness is advisory and never grants permissions.
        </p>

        {passports.length === 0 ? (
          <CapabilityIllustration surface="competency_readiness" />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 1fr) minmax(280px, 1.4fr)', gap: 16 }}>
            <div>
              <h3>Competency Passports</h3>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {passports.map((p) => (
                  <li key={p.employeeId}>
                    <button
                      type="button"
                      className={`btn${selectedId === p.employeeId ? ' primary' : ''}`}
                      style={{ width: '100%', textAlign: 'left', marginBottom: 6 }}
                      onClick={() => setSelectedId(p.employeeId)}
                    >
                      <strong>{p.title}</strong>
                      <br />
                      <span className="page-sub">
                        {p.summary.demonstrated} demonstrated · {p.summary.declaredOnly} declared only ·{' '}
                        {p.summary.notAuthorised} not authorised
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>{selected ? `${selected.title} — Passport` : 'Passport'}</h3>
              {selected ? (
                <>
                  <p className="page-sub">{selected.note}</p>
                  <ul>
                    {selected.entries.slice(0, 24).map((e) => (
                      <li key={e.competencyId}>
                        <strong>{e.title}</strong> — {e.state.replaceAll('_', ' ')}
                        <br />
                        <span className="page-sub">
                          declared={String(e.declared)} · demonstrated={String(e.demonstrated)} ·
                          available={String(e.operationallyAvailable)} · authorised={String(e.authorised)}
                          {e.limitations[0] ? ` · ${e.limitations[0]}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          </div>
        )}

        <h3 style={{ marginTop: 20 }}>Mission Readiness</h3>
        <textarea
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          rows={3}
          style={{ width: '100%' }}
          data-testid="competency-readiness-objective"
        />
        <div className="attention-toolbar" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !objective.trim()}
            data-testid="competency-readiness-assess"
            onClick={() => {
              setBusy(true);
              void window.mmg.workforce
                .competencyReadinessAssess({
                  objective,
                  toolAvailability: { openai_images: true, ffmpeg: true, tts: false, comfyui: false },
                })
                .then(async (raw) => {
                  const result = raw as { ok: boolean; message?: string; assessment?: MissionReadinessAssessment };
                  flashStatus(result.message ?? (result.ok ? 'Assessed.' : 'Failed.'), result.ok ? 'success' : 'warning');
                  if (result.assessment) setLatest(result.assessment);
                  await load();
                })
                .finally(() => setBusy(false));
            }}
          >
            Assess readiness
          </button>
        </div>

        {latest ? (
          <div style={{ marginTop: 12 }}>
            <p>
              Classification: <strong>{latest.classification.replaceAll('_', ' ')}</strong>
            </p>
            <p className="page-sub">{latest.evidenceNote}</p>
            {latest.gaps.length ? (
              <>
                <h4>Gaps</h4>
                <ul>
                  {latest.gaps.map((g) => (
                    <li key={`${g.capabilityId}-${g.kind}`}>
                      {g.title}: {g.kind.replaceAll('_', ' ')}
                      {g.governanceBlocker ? ' (governance blocker)' : ''} — {g.detail}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="page-sub">No structured gaps recorded for mandatory requirements.</p>
            )}
            {latest.strategies.length ? (
              <>
                <h4>Strategies</h4>
                <ul>
                  {latest.strategies.map((s) => (
                    <li key={s.id}>
                      <strong>{s.title}</strong> — {s.summary}
                      {s.requiresPreparation ? ' (requires preparation)' : ''}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {latest.governanceNotes.length ? (
              <p className="page-sub">{latest.governanceNotes.join(' ')}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
