import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { SoeConfigDto, SoeDatasetConfigDto, SoeTestResultDto } from '../../../shared/contracts';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type DatasetRow = Omit<SoeDatasetConfigDto, 'localRecords'>;

export function SoeSettings() {
  const { soeId = '' } = useParams();
  const navigate = useNavigate();
  const [config, setConfig] = useState<SoeConfigDto | null>(null);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<'enabled' | 'disabled'>('enabled');
  const [siteOrigin, setSiteOrigin] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [bucket, setBucket] = useState('');
  const [namespace, setNamespace] = useState('');
  const [assetRoots, setAssetRoots] = useState('');
  const [datasets, setDatasets] = useState<DatasetRow[]>([]);
  const [relationships, setRelationships] = useState('');
  const [report, setReport] = useState<SoeTestResultDto | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  function showConfig(next: SoeConfigDto) {
    setConfig(next);
    setTitle(next.title);
    setStatus(next.status);
    setSiteOrigin(next.siteOrigin);
    setEndpoint(next.endpoint);
    setBucket(next.bucket);
    setNamespace(next.namespace);
    setAssetRoots(next.assetRoots.join('\n'));
    setDatasets(next.datasets.map(({ file, identityField, titleField, kind }) => ({ file, identityField, titleField, kind })));
    setRelationships(Object.entries(next.relationships).map(([type, file]) => `${type} ${file}`).join('\n'));
    setDirty(false);
    setError('');
  }

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    void window.mmg.soe.config(soeId).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      showConfig(result.config);
    }).catch(() => {
      if (!cancelled) setError('Restart Control Centre so the Codex editor can reach the library.');
    }).finally(() => {
      if (!cancelled) setBusy(false);
    });
    return () => {
      cancelled = true;
    };
    // The open Codex decides the form. Field edits must not reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soeId]);

  function mark<T>(setter: (value: T) => void) {
    return (value: T) => {
      setDirty(true);
      setter(value);
    };
  }

  function leave() {
    if (dirty && !window.confirm('Leave without saving this Codex configuration?')) return;
    navigate(`/soe/${soeId}`);
  }

  async function save() {
    setBusy(true);
    try {
      const result = await window.mmg.soe.saveConfig({
        id: soeId,
        title,
        status,
        siteOrigin,
        endpoint,
        bucket,
        namespace,
        assetRoots: assetRoots.split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
        datasets,
        relationships: Object.fromEntries(relationships.split('\n').map((line) => {
          const [type, ...rest] = line.trim().split(/\s+/);
          return [type ?? '', rest.join(' ')] as const;
        }).filter(([type, file]) => type && file)),
      });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      showConfig(result.config);
      flashStatus('Codex configuration saved.', 'success');
    } catch (caught) {
      flashStatus(caught instanceof Error ? caught.message : 'The Codex configuration could not be saved.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const result = await window.mmg.soe.test(soeId);
      setReport(result);
      flashStatus(result.message, result.ok ? 'success' : 'warning');
    } catch (caught) {
      flashStatus(caught instanceof Error ? caught.message : 'The connection test failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function loadFromBucket() {
    setBusy(true);
    try {
      const result = await window.mmg.soe.refresh(soeId);
      flashStatus(result.message, result.ok ? 'success' : 'warning');
      const next = await window.mmg.soe.config(soeId);
      if (next.ok) setConfig(next.config);
    } catch (caught) {
      flashStatus(caught instanceof Error ? caught.message : 'The bucket could not be loaded.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function applyPublished() {
    if (!report?.suggested?.length) return;
    const current = new Map(datasets.map((row) => [row.file, row]));
    setDatasets(report.suggested.map((row) => current.get(row.file) ?? row));
    setDirty(true);
  }

  function updateDataset(index: number, patch: Partial<DatasetRow>) {
    setDatasets((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
    setDirty(true);
  }

  const localByFile = new Map((config?.datasets ?? []).map((row) => [row.file, row.localRecords]));

  return (
    <div className="journal-page">
      <header className="journal-editor-head">
        <div className="journal-editor-identity">
          <button type="button" className="btn" onClick={leave}>Back to records</button>
          <PageTitle hint="The working copy stays in this library until you load the bucket. Test reads the live index and does not publish.">
            Edit Codex configuration
          </PageTitle>
        </div>
      </header>
      <div className="journal-settings-page">
        {error ? <p className="page-sub">{error}</p> : null}
        {config ? (
          <section className="panel panel-titled">
            <div className="panel-titled-body journal-settings">
              <div className="journal-settings-grid">
                <label className="form-field span-2">Name
                  <input value={title} onChange={(event) => mark(setTitle)(event.target.value)} />
                </label>
                <label className="form-field">Slug
                  <input value={config.slug} readOnly />
                </label>
                <label className="form-field">Status
                  <select value={status} onChange={(event) => mark(setStatus)(event.target.value as 'enabled' | 'disabled')}>
                    <option value="enabled">Enabled</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </label>
                <label className="form-field">S3 endpoint
                  <input value={endpoint} placeholder="https://<account>.r2.cloudflarestorage.com" onChange={(event) => mark(setEndpoint)(event.target.value)} />
                </label>
                <label className="form-field">Bucket
                  <input value={bucket} onChange={(event) => mark(setBucket)(event.target.value)} />
                </label>
                <label className="form-field">Namespace
                  <input value={namespace} onChange={(event) => mark(setNamespace)(event.target.value)} />
                </label>
                <label className="form-field">Site
                  <input value={siteOrigin} onChange={(event) => mark(setSiteOrigin)(event.target.value)} />
                </label>
                <label className="form-field span-2">Asset roots
                  <textarea rows={3} value={assetRoots} onChange={(event) => mark(setAssetRoots)(event.target.value)} />
                </label>
                <label className="form-field span-2">Relationships
                  <textarea rows={6} value={relationships} placeholder="character characters.en.json" onChange={(event) => mark(setRelationships)(event.target.value)} />
                </label>
              </div>
              <div className="toolbar">
                <h3 style={{ margin: 0 }}>Datasets</h3>
                <span className="badge info">{datasets.length}</span>
              </div>
              <p className="page-sub">{`Local records stay empty until Load reads ${namespace || 'the namespace'}/index.json. A file that is not on disk is marked not loaded.`}</p>
              {datasets.map((row, index) => {
                const local = localByFile.get(row.file);
                return (
                  <div key={`${row.file}-${index}`} className="journal-settings-grid">
                    <label className="form-field span-2">File
                      <input aria-label={`Dataset ${index + 1} file`} value={row.file} onChange={(event) => updateDataset(index, { file: event.target.value })} />
                    </label>
                    <label className="form-field">Identity
                      <input aria-label={`Dataset ${index + 1} identity`} value={row.identityField} onChange={(event) => updateDataset(index, { identityField: event.target.value })} />
                    </label>
                    <label className="form-field">Title field
                      <input aria-label={`Dataset ${index + 1} title field`} value={row.titleField} onChange={(event) => updateDataset(index, { titleField: event.target.value })} />
                    </label>
                    <label className="form-field">Kind
                      <select aria-label={`Dataset ${index + 1} kind`} value={row.kind} onChange={(event) => updateDataset(index, { kind: event.target.value as DatasetRow['kind'] })}>
                        <option value="records">records</option>
                        <option value="categories">categories</option>
                      </select>
                    </label>
                    <label className="form-field">Local records
                      <input readOnly value={local == null ? 'not loaded' : String(local)} />
                    </label>
                    <div className="form-field">
                      <span>Dataset</span>
                      <button type="button" className="btn" onClick={() => { setDatasets((rows) => rows.filter((_, rowIndex) => rowIndex !== index)); setDirty(true); }}>Remove</button>
                    </div>
                  </div>
                );
              })}
              <div className="toolbar">
                <button type="button" className="btn" onClick={() => { setDatasets((rows) => [...rows, { file: '', identityField: 'id', titleField: 'title', kind: 'records' }]); setDirty(true); }}>Add dataset</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>Save</button>
                <button type="button" className="btn" disabled={busy || dirty} title={dirty ? 'Save the configuration before testing it' : 'Read the live index'} onClick={() => void test()}>Test connection</button>
                <button type="button" className="btn" disabled={busy || dirty} title={dirty ? 'Save the configuration before loading' : 'Copy the published snapshot into the working copy'} onClick={() => void loadFromBucket()}>Load from bucket</button>
              </div>
              {report ? (
                <>
                  <p className="page-sub">{report.message}</p>
                  {report.published?.length ? (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Published file</th>
                            <th>Records</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.published.map((item) => (
                            <tr key={item.file}>
                              <td><code>{item.file}</code></td>
                              <td>{item.records}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                  {report.aligned === false ? (
                    <button type="button" className="btn" onClick={applyPublished}>Use the published dataset list</button>
                  ) : null}
                </>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
