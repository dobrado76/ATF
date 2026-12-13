import { useEffect, useState } from 'react';
import type {
  LearningDashboard,
  LearningExperiment,
  LearningLesson,
  LearningPolicy,
  LearningProposalDraft,
} from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

const words = (value: string) => value.replaceAll('_', ' ');

export function OrganisationalLearningPanel() {
  const [dashboard, setDashboard] = useState<LearningDashboard | null>(null);
  const [policy, setPolicy] = useState<LearningPolicy | null>(null);
  const [lessons, setLessons] = useState<LearningLesson[]>([]);
  const [experiments, setExperiments] = useState<LearningExperiment[]>([]);
  const [proposals, setProposals] = useState<LearningProposalDraft[]>([]);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.learningList() as {
      ok: boolean;
      dashboard?: LearningDashboard;
      policy?: LearningPolicy;
      lessons?: LearningLesson[];
      experiments?: LearningExperiment[];
      proposals?: LearningProposalDraft[];
      message?: string;
    };
    if (result.ok) {
      setDashboard(result.dashboard ?? null);
      setPolicy(result.policy ?? null);
      setLessons(result.lessons ?? []);
      setExperiments(result.experiments ?? []);
      setProposals(result.proposals ?? []);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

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

  return (
    <section className="panel panel-titled" data-testid="organisational-learning">
      <div className="panel-titlebar">
        <h2>Organisational learning</h2>
        <span className="topbar-meta" data-testid="learning-coverage">
          {dashboard
            ? `${dashboard.evidenceCoverage.observations} observations · ${dashboard.evidenceCoverage.lessons} lessons · ${dashboard.evidenceCoverage.experimentsCompleted} experiments · ${dashboard.evidenceCoverage.proposalsOpen} proposals`
            : 'No evidence yet'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Process learning from verified work outcomes — not foundation-model retraining.
          Completed ≠ verified ≠ user-accepted ≠ later useful. Employee self-reports are never the principal signal.
        </p>

        <div className="attention-toolbar">
          <button type="button" className="btn" disabled={busy} data-testid="learning-ingest" onClick={() => void run(() => window.mmg.workforce.learningIngest())}>
            Ingest work outcomes
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} data-testid="learning-derive" onClick={() => void run(() => window.mmg.workforce.learningDerive())}>
            Derive lessons
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="learning-brief"
            onClick={() => void run(async () => {
              const result = await window.mmg.workforce.learningBrief() as { ok: boolean; context?: string; message?: string };
              if (result.ok) setBrief(result.context ?? result.message ?? '');
              return result;
            })}
          >
            Learning brief
          </button>
        </div>

        {policy ? (
          <div className="capability-probe" data-testid="learning-policy">
            <h3>Learning policy</h3>
            <p className="page-sub">Mode: <strong>{words(policy.mode)}</strong> · min samples {policy.minSamplesForSupport} · experiment cap ${policy.maxExperimentCostUsd}. Cannot expand own permissions.</p>
            <div className="attention-actions">
              {(['observe_only', 'recommend', 'execute_approved_experiments', 'apply_approved_low_risk', 'require_review'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`btn${policy.mode === mode ? ' btn-primary' : ''}`}
                  data-testid={`learning-policy-${mode}`}
                  disabled={busy}
                  onClick={() => void run(() => window.mmg.workforce.learningSetPolicy({ mode }))}
                >
                  {words(mode)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {dashboard ? (
          <div className="capability-probe" data-testid="learning-trends">
            <h3>Performance trends</h3>
            <p className="page-sub" data-testid="learning-uncertainty">{dashboard.uncertaintyNote}</p>
            {dashboard.trends.length === 0 ? (
              <p className="dash-empty">No comparable trends yet. Ingest verified work and derive again.</p>
            ) : (
              <ul data-testid="learning-trend-list">
                {dashboard.trends.slice(0, 8).map((trend) => (
                  <li key={`${trend.domain}-${trend.label}`}>
                    <strong>{trend.domain}</strong> · {trend.label}
                    <span className="topbar-meta">
                      {' '}· n={trend.sampleSize} · verified {(trend.verifiedRate * 100).toFixed(0)}% · ${trend.meanCostUsd.toFixed(3)} · uncertainty {trend.uncertainty.level}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {brief ? <pre className="assumption-advisor" data-testid="learning-brief-text">{brief}</pre> : null}

        <div className="capability-probe" data-testid="learning-lessons">
          <h3>Improvement hypotheses</h3>
          {lessons.length === 0 ? (
            <p className="page-sub">None yet.</p>
          ) : (
            <ul data-testid="learning-lesson-list">
              {lessons.slice(0, 12).map((lesson) => (
                <li key={lesson.id} data-testid="learning-lesson" data-status={lesson.status} data-domain={lesson.domain}>
                  <strong>[{lesson.domain}/{words(lesson.status)}]</strong> {lesson.statement}
                  <span className="topbar-meta"> · n={lesson.sampleSize} · {lesson.uncertainty.level} · {lesson.causationClaim}</span>
                  <div className="button-row">
                    <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.learningSetLessonStatus({ lessonId: lesson.id, status: 'supported', note: 'Owner confirmed.' }))}>Support</button>
                    <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.learningSetLessonStatus({ lessonId: lesson.id, status: 'rejected', note: 'Rejected by owner.' }))}>Reject</button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      data-testid="learning-draft-from-lesson"
                      onClick={() => void run(() => window.mmg.workforce.learningDraftExperiment({
                        title: `Experiment: ${lesson.configuration.subject ?? lesson.domain}`,
                        domain: lesson.domain,
                        hypothesis: lesson.hypothesis,
                        baseline: lesson.baseline,
                        expectedEffect: lesson.expectedEffect,
                        acceptanceCriteria: ['Verified success improves without raising mean cost including retries'],
                        evaluationPlan: 'Compare control vs treatment on complexity-matched work; keep evaluation definitions immutable.',
                        rollbackStrategy: 'Revert configuration hint; keep historical observations.',
                        lessonId: lesson.id,
                      }))}
                    >
                      Draft experiment
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="learning-experiments">
          <h3>Experiments</h3>
          {experiments.length === 0 ? (
            <p className="page-sub">None drafted.</p>
          ) : (
            <ul data-testid="learning-experiment-list">
              {experiments.map((experiment) => (
                <li key={experiment.id} data-testid="learning-experiment" data-status={experiment.status}>
                  <strong>{experiment.title}</strong>
                  <span className="topbar-meta"> · {words(experiment.status)} · cap ${experiment.costCapUsd}</span>
                  <p className="page-sub">{experiment.hypothesis}</p>
                  {experiment.resultSummary ? <p className="page-sub" data-testid="learning-experiment-result">{experiment.resultSummary}</p> : null}
                  <div className="button-row">
                    {experiment.status === 'draft' ? (
                      <button type="button" className="btn primary" disabled={busy} data-testid="learning-approve-experiment" onClick={() => void run(() => window.mmg.workforce.learningTransitionExperiment({ experimentId: experiment.id, status: 'approved' }))}>Approve</button>
                    ) : null}
                    {['approved', 'running'].includes(experiment.status) ? (
                      <button type="button" className="btn" disabled={busy} data-testid="learning-complete-experiment" onClick={() => void run(() => window.mmg.workforce.learningCompleteExperiment({ experimentId: experiment.id }))}>Complete comparison</button>
                    ) : null}
                    {experiment.status === 'completed' ? (
                      <>
                        <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.learningTransitionExperiment({ experimentId: experiment.id, status: 'retained' }))}>Retain</button>
                        <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.learningTransitionExperiment({ experimentId: experiment.id, status: 'reverted' }))}>Revert</button>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="learning-proposals">
          <h3>Recommended interventions</h3>
          {proposals.filter((item) => item.status === 'proposed').length === 0 ? (
            <p className="page-sub">None open.</p>
          ) : (
            <ul data-testid="learning-proposal-list">
              {proposals.filter((item) => item.status === 'proposed').map((proposal) => (
                <li key={proposal.id} data-testid="learning-proposal">
                  <strong>{proposal.title}</strong>
                  <span className="topbar-meta"> · → {words(proposal.promoteTarget)}</span>
                  <p className="page-sub">{proposal.hypothesis}</p>
                  <p className="page-sub">Baseline: {proposal.baseline}</p>
                  <p className="page-sub">Eval: {proposal.evaluationPlan}</p>
                  <p className="page-sub">Rollback: {proposal.rollbackStrategy}</p>
                  <button type="button" className="btn" disabled={busy} data-testid="learning-promote" onClick={() => void run(() => window.mmg.workforce.learningPromoteProposal({ proposalId: proposal.id }))}>
                    Promote
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
