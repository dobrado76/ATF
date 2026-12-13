import { useEffect, useState } from 'react';
import type {
  DocumentAdsCategoryPolicyDto,
  DocumentAdsStoreDto,
  DocumentsCatalogueDto,
} from '../../../shared/contracts';
import { flashStatus } from '../../state/statusBar';

function policyFor(
  store: DocumentAdsStoreDto | null,
  categoryId: string,
): DocumentAdsCategoryPolicyDto {
  const found = store?.categoryPolicies?.find((p) => p.categoryId === categoryId);
  if (found) return found;
  return {
    categoryId,
    enabled: store?.defaultEnabled ?? true,
    writeMfeMeta: store?.defaultWriteMfeMeta ?? true,
    includeSummary: true,
    includeKeywords: true,
  };
}

/**
 * Library-level Documents NTFS ADS / MyFileExplorer projection settings.
 * Kept out of the Documents browsing toolbar — configuration, not day-to-day navigation.
 */
export function DocumentsAdsSettingsPanel({ disabled }: { disabled?: boolean }) {
  const [store, setStore] = useState<DocumentAdsStoreDto | null>(null);
  const [categories, setCategories] = useState<DocumentsCatalogueDto['categories']>([]);
  const [supports, setSupports] = useState(true);
  const [busy, setBusy] = useState(false);

  const reload = () => {
    if (!window.mmg?.documentAds) return;
    void window.mmg.documentAds.platformSupports().then(setSupports);
    void window.mmg.documentAds.getStore().then(setStore).catch(() => setStore(null));
    void window.mmg.documents
      .get()
      .then((catalogue) => setCategories(catalogue.categories ?? []))
      .catch(() => setCategories([]));
  };

  useEffect(() => {
    reload();
  }, []);

  if (!window.mmg?.documentAds) return null;

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3>Documents · filesystem metadata (NTFS ADS)</h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Optional one-way projection of Documents catalogue fields onto Windows NTFS Alternate Data
          Streams so tools like MyFileExplorer can show MCC metadata beside the file. The catalogue
          stays authoritative. Requires an open library and NTFS.
        </p>
        {!supports ? (
          <p className="page-sub" style={{ color: 'var(--color-warning, #e8b86d)' }}>
            This computer does not report NTFS named-stream support. Settings still save; projection
            will stay inactive until a supporting volume is used.
          </p>
        ) : null}

        <label className="form-field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="checkbox"
            checked={store?.defaultEnabled ?? true}
            disabled={disabled || busy || !store}
            onChange={(e) => {
              setBusy(true);
              void window.mmg.documentAds
                .setDefaults({ defaultEnabled: e.target.checked })
                .then((next) => {
                  setStore(next);
                  flashStatus(
                    e.target.checked
                      ? 'Default: write NTFS metadata (ADS) on.'
                      : 'Default: write NTFS metadata (ADS) off.',
                    'info',
                  );
                })
                .catch((err) =>
                  flashStatus(err instanceof Error ? err.message : 'Could not save defaults', 'error'),
                )
                .finally(() => setBusy(false));
            }}
          />
          <span>
            <strong>Write NTFS metadata (ADS)</strong> — default for categories without an override.
            Writes the <code>mcc_document</code> named stream on categorised files.
          </span>
        </label>

        <label className="form-field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="checkbox"
            checked={store?.defaultWriteMfeMeta ?? true}
            disabled={disabled || busy || !store || !(store?.defaultEnabled ?? true)}
            onChange={(e) => {
              setBusy(true);
              void window.mmg.documentAds
                .setDefaults({ defaultWriteMfeMeta: e.target.checked })
                .then((next) => {
                  setStore(next);
                  flashStatus(
                    e.target.checked
                      ? 'Default: also project mfe_meta on.'
                      : 'Default: also project mfe_meta off.',
                    'info',
                  );
                })
                .catch((err) =>
                  flashStatus(err instanceof Error ? err.message : 'Could not save defaults', 'error'),
                )
                .finally(() => setBusy(false));
            }}
          />
          <span>
            <strong>Also project mfe_meta</strong> — merge MCC-owned <code>mcc_*</code> keys into
            MyFileExplorer’s user-metadata stream (other keys are left alone).
          </span>
        </label>

        <div style={{ marginTop: 12 }}>
          <h4 style={{ margin: '0 0 8px', fontSize: 13 }}>Per category</h4>
          {categories.length === 0 ? (
            <p className="page-sub">Open a library with Documents categories to override per category.</p>
          ) : (
            <table className="table" style={{ fontSize: 12 }}>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Write ADS</th>
                  <th>mfe_meta</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => {
                  const policy = policyFor(store, cat.id);
                  return (
                    <tr key={cat.id}>
                      <td>{cat.title}</td>
                      <td>
                        <input
                          type="checkbox"
                          checked={policy.enabled}
                          disabled={disabled || busy}
                          aria-label={`Write ADS for ${cat.title}`}
                          onChange={(e) => {
                            setBusy(true);
                            void window.mmg.documentAds
                              .saveCategoryPolicy(cat.id, { enabled: e.target.checked })
                              .then(setStore)
                              .catch((err) =>
                                flashStatus(
                                  err instanceof Error ? err.message : 'Could not save policy',
                                  'error',
                                ),
                              )
                              .finally(() => setBusy(false));
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={policy.writeMfeMeta}
                          disabled={disabled || busy || !policy.enabled}
                          aria-label={`Project mfe_meta for ${cat.title}`}
                          onChange={(e) => {
                            setBusy(true);
                            void window.mmg.documentAds
                              .saveCategoryPolicy(cat.id, { writeMfeMeta: e.target.checked })
                              .then(setStore)
                              .catch((err) =>
                                flashStatus(
                                  err instanceof Error ? err.message : 'Could not save policy',
                                  'error',
                                ),
                              )
                              .finally(() => setBusy(false));
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn"
                          style={{ fontSize: 12, padding: '2px 8px' }}
                          disabled={disabled || busy || !policy.enabled}
                          title="Force rebuild ADS for this category"
                          onClick={() => {
                            setBusy(true);
                            void window.mmg.documentAds
                              .sync({ force: true, categoryId: cat.id })
                              .then((result) => {
                                setStore(result.store);
                                flashStatus(
                                  `ADS sync (${cat.title}): ${result.summary.updated} updated, ${result.summary.failed} failed`,
                                  result.summary.failed ? 'warning' : 'success',
                                );
                              })
                              .catch((err) =>
                                flashStatus(
                                  err instanceof Error ? err.message : 'ADS sync failed',
                                  'error',
                                ),
                              )
                              .finally(() => setBusy(false));
                          }}
                        >
                          Rebuild
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ marginTop: 16 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: 13 }}>Copy MFE pack</h4>
          <p className="page-sub" style={{ marginTop: 0 }}>
            Exports a <strong>MyFileExplorer metadata-set definition</strong> (field names like{' '}
            <code>mcc_title</code>, <code>mcc_status</code>) to the clipboard. It does not copy your
            documents. In MyFileExplorer: import the pack under Metadata → Manage sets → Pack, then
            bind that set to each Documents category root so columns and Power Search work. Without
            this, ADS Manager can still show the raw <code>mcc_document</code> stream.
          </p>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy}
            onClick={() => {
              void window.mmg.documentAds.exportMfePack().then((result) => {
                const text = JSON.stringify(result.pack, null, 2);
                void navigator.clipboard.writeText(text).then(
                  () =>
                    flashStatus(
                      'MyFileExplorer metadata pack copied — import in MFE, then bind each category root.',
                      'success',
                    ),
                  () => flashStatus('Could not copy pack to clipboard', 'error'),
                );
              });
            }}
          >
            Copy MFE pack
          </button>
        </div>
      </div>
    </section>
  );
}
