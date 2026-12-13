import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ASSET_TYPES } from '../../../shared/assetTypes';
import { formatLabel } from '../../lib/formatLabel';
import { PageTitle } from '../../components/PageTitle';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Dedicated create screen for a new work (asset) under an IP class. */
export function AssetCreatePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ips = useAppStore((s) => s.ips);
  const assets = useAppStore((s) => s.assets);
  const refresh = useAppStore((s) => s.refresh);

  const activeIps = useMemo(
    () =>
      [...ips]
        .filter((ip) => ip.status !== 'archived')
        .sort((a, b) => {
          const ao = typeof a.displayOrder === 'number' ? a.displayOrder : Number.MAX_SAFE_INTEGER;
          const bo = typeof b.displayOrder === 'number' ? b.displayOrder : Number.MAX_SAFE_INTEGER;
          if (ao !== bo) return ao - bo;
          return (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' });
        }),
    [ips],
  );

  const [ipId, setIpId] = useState(params.get('ipId') ?? '');
  const [title, setTitle] = useState('');
  const [assetType, setAssetType] = useState('book');
  const [status, setStatus] = useState('idea');
  const [priority, setPriority] = useState('medium');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ipId && activeIps[0]?.id) setIpId(activeIps[0].id);
  }, [ipId, activeIps]);

  const nextDisplayOrder = useMemo(() => {
    const siblings = assets.filter((a) => a.ipId === ipId);
    return (
      siblings.reduce(
        (max, a) => Math.max(max, typeof a.displayOrder === 'number' ? a.displayOrder : -10),
        -10,
      ) + 10
    );
  }, [assets, ipId]);

  const submit = async () => {
    const ip = activeIps.find((row) => row.id === ipId) ?? ips.find((row) => row.id === ipId);
    if (!ip) return flashStatus('Select an IP class.');
    const folderName = slugify(title);
    if (!title.trim() || !folderName) return flashStatus('Title is required.');

    setBusy(true);
    const ipSlug = ip.path.split('/')[1] ?? slugify(ip.title ?? ip.id);
    const result = await window.mmg.entities.create({
      entityType: 'asset',
      ipSlug,
      record: {
        title: title.trim(),
        slug: folderName,
        assetType,
        status,
        priority,
        ...(code.trim() ? { code: code.trim() } : {}),
        ipId: ip.id,
        displayOrder: nextDisplayOrder,
        createdAt: new Date().toISOString(),
      },
    });
    setBusy(false);
    if (!result.ok) return flashStatus(result.message ?? 'Create failed');
    await refresh();
    navigate(`/assets/${result.detail.summary.id}`);
  };

  return (
    <div>
      <p className="page-sub">
        <Link to="/ip">IP Explorer</Link>
      </p>
      <PageTitle hint="An asset is a work inside an IP class (book, paper, site, …) — not the class itself.">New asset</PageTitle>

      <section className="panel" style={{ maxWidth: 560 }}>
        <label className="form-field">
          <span>IP class</span>
          <select value={ipId} onChange={(e) => setIpId(e.target.value)}>
            <option value="">Select IP…</option>
            {activeIps.map((ip) => (
              <option key={ip.id} value={ip.id}>
                {ip.title ?? ip.id}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>Title</span>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void submit()}
          />
        </label>
        <label className="form-field">
          <span>Code</span>
          <input
            placeholder="e.g. NF2"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <label className="form-field">
          <span>Type</span>
          <select value={assetType} onChange={(e) => setAssetType(e.target.value)}>
            {ASSET_TYPES.map((t) => (
              <option key={t} value={t}>
                {formatLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {[
              'idea',
              'research',
              'drafting',
              'active_development',
              'review',
              'ready',
              'published',
              'maintained',
            ].map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>Priority</span>
          <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            {['critical', 'high', 'medium', 'low', 'someday'].map((p) => (
              <option key={p} value={p}>
                {formatLabel(p)}
              </option>
            ))}
          </select>
        </label>

        <div className="toolbar" style={{ marginBottom: 0, marginTop: 16 }}>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void submit()}>
            Create asset
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => navigate('/ip')}>
            Cancel
          </button>
        </div>
      </section>
    </div>
  );
}
