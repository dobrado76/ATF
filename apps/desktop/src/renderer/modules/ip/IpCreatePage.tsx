import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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

/** Dedicated create screen for a new IP class (collection of works). */
export function IpCreatePage() {
  const navigate = useNavigate();
  const ips = useAppStore((s) => s.ips);
  const refresh = useAppStore((s) => s.refresh);

  const nextDisplayOrder = useMemo(
    () =>
      ips.reduce(
        (max, ip) => Math.max(max, typeof ip.displayOrder === 'number' ? ip.displayOrder : -10),
        -10,
      ) + 10,
    [ips],
  );

  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('active');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const folderName = slugify(title);
    if (!title.trim() || !folderName) return flashStatus('Title is required.');
    setBusy(true);
    const result = await window.mmg.entities.create({
      entityType: 'ip',
      record: {
        title: title.trim(),
        slug: folderName,
        status,
        displayOrder: nextDisplayOrder,
      },
    });
    setBusy(false);
    if (!result.ok) return flashStatus(result.message ?? 'Create failed');
    await refresh();
    navigate(`/ip/${result.detail.summary.id}`);
  };

  return (
    <div>
      <p className="page-sub">
        <Link to="/ip">IP Explorer</Link>
      </p>
      <PageTitle hint="An IP class is a collection (for example Harborlight Press). Works live as assets inside it.">New IP class</PageTitle>

      <section className="panel" style={{ maxWidth: 560 }}>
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
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {['idea', 'active', 'maintained', 'paused'].map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>
        </label>

        <div className="toolbar" style={{ marginBottom: 0, marginTop: 16 }}>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void submit()}>
            Create IP
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => navigate('/ip')}>
            Cancel
          </button>
        </div>
      </section>
    </div>
  );
}
