import { useCallback, useEffect, useState } from 'react';
import type {
  LinkVerificationDto,
  PublicationAppealScoreDto,
  ScientificPlatformRowDto,
} from '../../../shared/contracts';
import { hasMmg } from '../../mmg/api';
import { SectionTitle } from '../../components/PageTitle';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

type Props = {
  assetId: string;
  assetTitle: string;
  assetDir: string;
  ipSlug: string;
  refreshToken: number;
  onChanged: () => void;
  onEditPublication: (id: string) => void;
};

export function ScientificPaperPlatformsPanel({
  assetId,
  assetTitle,
  assetDir,
  ipSlug,
  refreshToken,
  onChanged,
  onEditPublication,
}: Props) {
  const [rows, setRows] = useState<ScientificPlatformRowDto[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [appealDetail, setAppealDetail] = useState<PublicationAppealScoreDto | null>(null);
  const [appealNotice, setAppealNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!hasMmg()) {
      setRows([]);
      return;
    }
    try {
      setRows(await window.mmg.publications.scientificPlatforms(assetId));
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    }
  }, [assetId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshToken]);

  const verifyOne = async (publicationId: string) => {
    setBusy(publicationId);
    try {
      const result = await window.mmg.publications.verifyLink(publicationId);
      flashStatus(
        result.live
          ? `Link live (${result.httpStatus}) — article ${result.articleMatch}`
          : `Link check failed: ${result.error ?? result.httpStatus ?? 'unknown'}`,
      );
      await reload();
      void useAppStore.getState().refresh();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const verifyAll = async () => {
    setBusy('all');
    try {
      const results = await window.mmg.publications.verifyAll(assetId);
      const live = results.filter((r) => r.live).length;
      flashStatus(`Verified ${results.length} links — ${live} live.`);
      await reload();
      void useAppStore.getState().refresh();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const scoreAppeal = async (publicationId: string) => {
    setBusy(`ai-${publicationId}`);
    setAppealNotice(null);
    try {
      const result = await window.mmg.publications.scoreAppeal({
        publicationId,
        disclosureAccepted: true,
      });
      if (!result.ok) {
        setAppealNotice(result.message);
        flashStatus(result.message, 'warning');
        return;
      }
      setAppealDetail(result.appeal);
      flashStatus(`Appeal score: ${result.appeal.overallScore}/100.`, 'success');
      await reload();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setAppealNotice(message);
      flashStatus(message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const addPlatform = async (platform: string) => {
    setBusy(`add-${platform}`);
    try {
      const res = await window.mmg.entities.create({
        entityType: 'publication',
        record: {
          title: `${assetTitle} — ${platform}`,
          assetId,
          platform,
          status: 'draft',
        },
        assetDir,
        ipSlug,
      });
      if (!res.ok) {
        flashStatus(res.message ?? 'Create failed');
        return;
      }
      flashStatus(`Created draft publication for ${platform}`);
      onChanged();
      await reload();
      if (res.detail?.summary?.id) onEditPublication(res.detail.summary.id);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const doneCount = rows.filter((r) => r.coverageState === 'satisfied').length;

  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <SectionTitle hint="Track Zenodo, ORCID, ResearchGate, PhilArchive, Google Scholar, and SSRN deposits. Verify links are live and resolve to the correct article; use AI to score abstract appeal.">
          Academic platform checklist ({doneCount}/{rows.length})
        </SectionTitle>
        <button
          type="button"
          className="btn"
          disabled={Boolean(busy) || !hasMmg()}
          onClick={() => void verifyAll()}
        >
          Verify all links
        </button>
      </div>

      <table className="table">
        <thead>
          <tr>
            <th>Platform</th>
            <th>Status</th>
            <th>Link</th>
            <th>Verification</th>
            <th>Appeal</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.platform}>
              <td>{row.label}</td>
              <td>
                <span className={`badge ${coverageBadge(row.coverageState)}`}>
                  {row.coverageState}
                </span>
              </td>
              <td className="topbar-meta">
                {row.url ? (
                  <a href={row.url} target="_blank" rel="noreferrer">
                    {truncate(row.url, 48)}
                  </a>
                ) : (
                  '—'
                )}
              </td>
              <td>
                {row.verification ? (
                  <VerificationBadge verification={row.verification} />
                ) : row.url ? (
                  'Not checked'
                ) : (
                  '—'
                )}
              </td>
              <td>
                {row.latestAppealScore != null ? (
                  <span className={`badge ${appealBadge(row.latestAppealScore)}`}>
                    {row.latestAppealScore}/100
                  </span>
                ) : (
                  '—'
                )}
              </td>
              <td>
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  {!row.publicationId ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={Boolean(busy)}
                      onClick={() => void addPlatform(row.platform)}
                    >
                      Add
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn"
                        disabled={Boolean(busy) || !row.url}
                        onClick={() => void verifyOne(row.publicationId!)}
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        className="btn"
                        title="Score how compelling this listing is, from 0 to 100, and suggest improvements. AI must be enabled in Settings."
                        disabled={Boolean(busy)}
                        onClick={() => void scoreAppeal(row.publicationId!)}
                      >
                        {busy === `ai-${row.publicationId}` ? 'Scoring…' : 'Score appeal'}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={Boolean(busy)}
                        onClick={() => onEditPublication(row.publicationId!)}
                      >
                        Edit
                      </button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {appealNotice ? <p className="fixture-banner">{appealNotice}</p> : null}
      {appealDetail ? (
        <div style={{ marginTop: 12 }}>
          <h4>Latest AI appeal assessment</h4>
          <p className="page-sub">{appealDetail.summary}</p>
          <ul>
            {appealDetail.suggestions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p className="topbar-meta">
            Scores — overall {appealDetail.overallScore}, abstract {appealDetail.abstractAppeal},
            clarity {appealDetail.clarity}, discoverability {appealDetail.discoverability}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function VerificationBadge({ verification }: { verification: LinkVerificationDto }) {
  const tone =
    verification.live && verification.articleMatch === 'match'
      ? 'success'
      : verification.live
        ? 'warning'
        : 'danger';
  return (
    <span className={`badge ${tone}`} title={verification.matchEvidence.join('; ')}>
      {verification.live ? `live ${verification.httpStatus ?? ''}` : 'dead'} ·{' '}
      {verification.articleMatch}
    </span>
  );
}

function coverageBadge(state: string): string {
  if (state === 'satisfied') return 'success';
  if (state === 'missing') return 'danger';
  if (state === 'planned' || state === 'scheduled') return 'warning';
  return 'info';
}

function appealBadge(score: number): string {
  if (score >= 75) return 'success';
  if (score >= 50) return 'warning';
  return 'danger';
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
