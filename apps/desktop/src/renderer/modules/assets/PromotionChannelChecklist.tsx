import { useCallback, useEffect, useState } from 'react';
import type { LinkVerificationDto, PromotionChannelRowDto } from '../../../shared/contracts';
import { hasMmg } from '../../mmg/api';
import { SectionTitle } from '../../components/PageTitle';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

type Props = {
  title: string;
  description: string;
  assetId: string;
  assetTitle: string;
  assetDir: string;
  ipSlug: string;
  kind: 'shoutout' | 'video';
  refreshToken: number;
  onChanged: () => void;
  onEditPromotion: (id: string) => void;
};

export function PromotionChannelChecklist({
  title,
  description,
  assetId,
  assetTitle,
  assetDir,
  ipSlug,
  kind,
  refreshToken,
  onChanged,
  onEditPromotion,
}: Props) {
  const [rows, setRows] = useState<PromotionChannelRowDto[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!hasMmg()) {
      setRows([]);
      return;
    }
    try {
      setRows(
        kind === 'shoutout'
          ? await window.mmg.publications.scientificShoutouts(assetId)
          : await window.mmg.publications.scientificVideos(assetId),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    }
  }, [assetId, kind]);

  useEffect(() => {
    void reload();
  }, [reload, refreshToken]);

  const verifyOne = async (promotionId: string) => {
    setBusy(promotionId);
    try {
      const result = await window.mmg.publications.verifyPromotion(promotionId);
      flashStatus(
        result.live
          ? `Link live (${result.httpStatus}) — content ${result.articleMatch}`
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
      const results =
        kind === 'shoutout'
          ? await window.mmg.publications.verifyAllShoutouts(assetId)
          : await window.mmg.publications.verifyAllVideos(assetId);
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

  const addChannel = async (channel: string) => {
    setBusy(`add-${channel}`);
    try {
      const res = await window.mmg.entities.create({
        entityType: 'promotion',
        record: {
          title: `${assetTitle} — ${channel} ${kind === 'video' ? 'video' : 'shout-out'}`,
          assetId,
          channel,
          status: 'planned',
          approvalState: 'draft',
          provenance: { sourceKind: 'human' },
        },
        assetDir,
        ipSlug,
      });
      if (!res.ok) {
        flashStatus(res.message ?? 'Create failed');
        return;
      }
      flashStatus(`Created promotion for ${channel}`);
      onChanged();
      await reload();
      if (res.detail?.summary?.id) onEditPromotion(res.detail.summary.id);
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
        <SectionTitle hint={description}>
          {title} ({doneCount}/{rows.length})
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
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.channel}>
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
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  {!row.promotionId ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={Boolean(busy)}
                      onClick={() => void addChannel(row.channel)}
                    >
                      Add
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn"
                        disabled={Boolean(busy) || !row.url}
                        onClick={() => void verifyOne(row.promotionId!)}
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={Boolean(busy)}
                        onClick={() => onEditPromotion(row.promotionId!)}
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

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
