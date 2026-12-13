import { useEffect, useState } from 'react';
import type { MetacognitionAssessment, MetacognitionFinding } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

function FindingList({
  title,
  testId,
  items,
}: {
  title: string;
  testId: string;
  items: MetacognitionFinding[];
}) {
  return (
    <div className="capability-probe" data-testid={testId}>
      <h4>{title}</h4>
      {items.length ? (
        <ul className="workforce-assignment-list">
          {items.map((item) => (
            <li key={item.id} className="workforce-assignment-row">
              <span>{item.title}</span>
              <small>
                {item.calibration} · {item.impact} · n={item.sampleSize}
                {item.evidenceRefs.length ? ` · ${item.evidenceRefs.slice(0, 2).join(', ')}` : ''}
              </small>
              <p className="page-sub">{item.detail}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="page-sub">None in this assessment.</p>
      )}
    </div>
  );
}

export function MetacognitionPanel() {
  const [assessment, setAssessment] = useState<MetacognitionAssessment | null>(null);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.metacognitionLatest() as {
      ok: boolean;
      assessment?: MetacognitionAssessment | null;
      brief?: string;
    };
    if (result.ok) {
      setAssessment(result.assessment ?? null);
      setBrief(result.brief ?? '');
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string; assessment?: MetacognitionAssessment; brief?: string };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.ok && result.assessment) {
        setAssessment(result.assessment);
        setBrief(result.brief ?? '');
      } else {
        await load();
      }
      return result;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-titled" data-testid="organisational-metacognition">
      <div className="panel-titlebar">
        <h2>Organisational self-assessment</h2>
        <span className="topbar-meta" data-testid="metacognition-meta">
          {assessment
            ? `${assessment.strengths.length} strengths · ${assessment.weaknesses.length} weaknesses · ${assessment.unknowns.length} unknown`
            : 'No assessment yet'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Evidence-backed model of what MCC knows, can do, and cannot yet do — introspective operations, not consciousness.
          No opaque intelligence score. Titles and confident answers are not competence evidence.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="metacognition-assess"
            onClick={() => void run(() => window.mmg.workforce.metacognitionAssess())}
          >
            Run self-assessment
          </button>
        </div>

        {assessment ? (
          <>
            <div className="capability-probe" data-testid="metacognition-coverage">
              <h3>Evidence coverage</h3>
              <p className="page-sub">{assessment.evidenceCoverage.note}</p>
              <ul>
                <li>Work specs: {assessment.evidenceCoverage.workSpecs}</li>
                <li>Capability runs: {assessment.evidenceCoverage.capabilityRuns}</li>
                <li>Learning observations: {assessment.evidenceCoverage.learningObservations}</li>
                <li>Open assumptions: {assessment.evidenceCoverage.assumptionsOpen}</li>
                <li>Integrity findings: {assessment.evidenceCoverage.integrityFindings}</li>
                <li>Knowledge gaps: {assessment.evidenceCoverage.knowledgeGaps}</li>
              </ul>
              <h4>Reliability trends</h4>
              <ul data-testid="metacognition-trends">
                {assessment.reliabilityTrends.map((line) => <li key={line}>{line}</li>)}
              </ul>
            </div>

            <FindingList title="Verified strengths" testId="metacognition-strengths" items={assessment.strengths} />
            <FindingList title="Known weaknesses" testId="metacognition-weaknesses" items={assessment.weaknesses} />
            <FindingList title="Unknown / not evaluated" testId="metacognition-unknowns" items={assessment.unknowns} />
            <FindingList title="Overconfidence signals" testId="metacognition-overconfidence" items={assessment.overconfidence} />
            <FindingList title="Highest-impact limitations" testId="metacognition-highest" items={assessment.highestImpactLimitations} />

            <div className="capability-probe" data-testid="metacognition-advisor">
              <h3>Advisor challenges</h3>
              <ul>
                {assessment.advisorChallengeNotes.map((line) => <li key={line}>{line}</li>)}
              </ul>
            </div>

            <div className="capability-probe" data-testid="metacognition-proposals">
              <h3>Improvement proposals</h3>
              <ul>
                {assessment.proposals.map((item) => (
                  <li key={item.id} className="workforce-assignment-row">
                    <span>{item.title}</span>
                    <small>{item.target} · {item.rationale.slice(0, 160)}</small>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      data-testid={`metacognition-promote-${item.id}`}
                      onClick={() => void run(() => window.mmg.workforce.metacognitionPromoteProposal({
                        assessmentId: assessment.id,
                        proposalId: item.id,
                      }))}
                    >
                      {item.target === 'product_evolution' ? 'Promote to Product Evolution' : 'Record recommendation'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : null}

        {brief ? (
          <div className="capability-probe" data-testid="metacognition-brief">
            <h3>Brief</h3>
            <pre className="assumption-advisor">{brief}</pre>
          </div>
        ) : null}
      </div>
    </section>
  );
}
