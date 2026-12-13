import { useEffect, useState } from 'react';
import { FolderSearch, X } from 'lucide-react';
import type { GithubBindingDto } from '../../shared/contracts';
import { hasMmg } from '../mmg/api';
import {
  ASSET_LINK_KINDS,
  type AssetLink,
  type AssetLinkKind,
  linkDisplayTitle,
  linkKindLabel,
  newAssetLinkId,
  openAssetLink,
  parseAssetLinks,
} from '../lib/assetLinks';
import { flashStatus } from '../state/statusBar';

const DELIVERABLE_STATUSES = ['planned', 'in_progress', 'blocked', 'done', 'cancelled'] as const;

function updateLink(links: AssetLink[], linkIdx: number, patch: Partial<AssetLink>): AssetLink[] {
  const next = links.slice();
  next[linkIdx] = { ...links[linkIdx], ...patch };
  return next;
}

/** Campaign deliverables editor with nested reusable Asset Links. */
export function CampaignDeliverablesEditor({
  value,
  onChange,
}: {
  value: Array<Record<string, unknown>>;
  onChange: (next: Array<Record<string, unknown>>) => void;
}) {
  const rows = Array.isArray(value) ? value : [];
  const [githubBindings, setGithubBindings] = useState<GithubBindingDto[]>([]);

  useEffect(() => {
    if (!hasMmg()) return;
    let cancelled = false;
    void window.mmg.github
      .listBindings()
      .then((list) => {
        if (!cancelled) setGithubBindings(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setGithubBindings([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateRow = (idx: number, patch: Record<string, unknown>) => {
    const next = rows.slice();
    next[idx] = { ...rows[idx], ...patch };
    onChange(next);
  };

  const setLinks = (idx: number, links: AssetLink[]) => {
    updateRow(idx, { links: links.length ? links : null });
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 13 }}>Deliverables</strong>
        <button
          type="button"
          className="btn"
          onClick={() => onChange([...rows, { title: '', status: 'planned', links: [] }])}
        >
          + Add
        </button>
      </div>
      {rows.length === 0 ? <p className="page-sub">None.</p> : null}
      {rows.map((row, idx) => {
        const links = parseAssetLinks(row.links);
        return (
          <div key={idx} className="panel" style={{ marginTop: 8, marginBottom: 0 }}>
            <div className="form-grid">
              <label className="form-field">
                <span>Title</span>
                <input
                  value={String(row.title ?? '')}
                  onChange={(e) => updateRow(idx, { title: e.target.value })}
                />
              </label>
              <label className="form-field">
                <span>Channel</span>
                <input
                  value={String(row.channel ?? '')}
                  onChange={(e) => updateRow(idx, { channel: e.target.value })}
                />
              </label>
              <label className="form-field">
                <span>Status</span>
                <select
                  value={String(row.status ?? 'planned')}
                  onChange={(e) => updateRow(idx, { status: e.target.value })}
                >
                  {DELIVERABLE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Due at</span>
                <input
                  type="date"
                  value={String(row.dueAt ?? '').slice(0, 10)}
                  onChange={(e) =>
                    updateRow(idx, {
                      dueAt: e.target.value ? `${e.target.value}T12:00:00.000Z` : null,
                    })
                  }
                />
              </label>
            </div>

            <div style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="topbar-meta">Asset links ({links.length})</span>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    setLinks(idx, [
                      ...links,
                      { id: newAssetLinkId(), kind: 'url', value: 'https://' },
                    ])
                  }
                >
                  + Link
                </button>
              </div>
              {links.map((link, linkIdx) => (
                <div key={link.id} className="form-grid" style={{ marginTop: 8, alignItems: 'end' }}>
                  <label className="form-field">
                    <span>Kind</span>
                    <select
                      value={link.kind}
                      onChange={(e) => {
                        setLinks(
                          idx,
                          updateLink(links, linkIdx, {
                            kind: e.target.value as AssetLinkKind,
                            value: '',
                          }),
                        );
                      }}
                    >
                      {ASSET_LINK_KINDS.map((k) => (
                        <option key={k.value} value={k.value}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Label</span>
                    <input
                      value={link.label ?? ''}
                      onChange={(e) => {
                        setLinks(
                          idx,
                          updateLink(links, linkIdx, {
                            label: e.target.value.trim() || undefined,
                          }),
                        );
                      }}
                    />
                  </label>
                  <label className="form-field" style={{ gridColumn: '1 / -1' }}>
                    <span>{linkKindLabel(link.kind)}</span>
                    {link.kind === 'github_repo' ? (
                      <div className="path-field-row">
                        <select
                          value={link.value}
                          onChange={(e) => {
                            setLinks(idx, updateLink(links, linkIdx, { value: e.target.value }));
                          }}
                        >
                          <option value="">— Select binding —</option>
                          {link.value &&
                          !githubBindings.some((b) => `${b.owner}/${b.repo}` === link.value) ? (
                            <option value={link.value}>{link.value} (manual)</option>
                          ) : null}
                          {githubBindings.map((b) => {
                            const v = `${b.owner}/${b.repo}`;
                            return (
                              <option key={b.id} value={v}>
                                {v}
                                {b.ipSlug ? ` → ${b.ipSlug}` : ''}
                              </option>
                            );
                          })}
                        </select>
                        <input
                          value={link.value}
                          onChange={(e) => {
                            setLinks(idx, updateLink(links, linkIdx, { value: e.target.value }));
                          }}
                          placeholder="owner/repo"
                          spellCheck={false}
                        />
                      </div>
                    ) : link.kind === 'url' ? (
                      <div className="path-field-row">
                        <input
                          type="url"
                          value={link.value}
                          onChange={(e) => {
                            setLinks(idx, updateLink(links, linkIdx, { value: e.target.value }));
                          }}
                          placeholder="https://"
                          spellCheck={false}
                        />
                        <button
                          type="button"
                          className="btn"
                          title="Open"
                          onClick={() => {
                            void openAssetLink(link).then((res) => {
                              if (!res.ok) flashStatus(res.message ?? 'Could not open', 'error');
                            });
                          }}
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => setLinks(idx, links.filter((l) => l.id !== link.id))}
                        >
                          Remove
                        </button>
                      </div>
                    ) : link.kind === 'document' ? (
                      <div className="path-field-row">
                        <input
                          value={link.value}
                          onChange={(e) => {
                            setLinks(idx, updateLink(links, linkIdx, { value: e.target.value }));
                          }}
                          placeholder="mmg://documents/{categoryId}/{entryId}"
                          spellCheck={false}
                        />
                        <button
                          type="button"
                          className="btn"
                          title="Open"
                          onClick={() => {
                            void openAssetLink(link).then((res) => {
                              if (!res.ok) flashStatus(res.message ?? 'Could not open', 'error');
                            });
                          }}
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => setLinks(idx, links.filter((l) => l.id !== link.id))}
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="path-field-row">
                        <input
                          value={link.value}
                          onChange={(e) => {
                            setLinks(idx, updateLink(links, linkIdx, { value: e.target.value }));
                          }}
                          placeholder={
                            link.kind === 'external_file'
                              ? 'Absolute file path'
                              : 'Absolute folder path'
                          }
                          spellCheck={false}
                        />
                        <button
                          type="button"
                          className="btn icon"
                          title={
                            link.kind === 'lsm_project'
                              ? 'Select LSM project folder'
                              : link.kind === 'external_file'
                                ? 'Select file'
                                : 'Select folder'
                          }
                          aria-label={
                            link.kind === 'lsm_project'
                              ? 'Select LSM project folder'
                              : link.kind === 'external_file'
                                ? 'Select file'
                                : 'Select folder'
                          }
                          onClick={() => {
                            void (async () => {
                              if (link.kind === 'external_file') {
                                const files = await window.mmg.shell.pickFiles({
                                  title: 'Select file',
                                });
                                const picked = files[0];
                                if (picked) setLinks(idx, updateLink(links, linkIdx, { value: picked }));
                                return;
                              }
                              if (link.kind === 'lsm_project') {
                                const picked = await window.mmg.shell.pickLsmProject({
                                  assetType: 'other',
                                  title: 'Select LSM project folder',
                                });
                                if (!picked.ok) {
                                  if (!picked.cancelled) flashStatus(picked.error, 'error');
                                  return;
                                }
                                setLinks(idx, updateLink(links, linkIdx, { value: picked.path }));
                                return;
                              }
                              const picked = await window.mmg.shell.pickDirectory({
                                title: 'Select folder',
                              });
                              if (picked) setLinks(idx, updateLink(links, linkIdx, { value: picked }));
                            })();
                          }}
                        >
                          <FolderSearch size={15} strokeWidth={1.75} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="btn icon"
                          disabled={!link.value.trim()}
                          title="Clear"
                          aria-label="Clear"
                          onClick={() => setLinks(idx, updateLink(links, linkIdx, { value: '' }))}
                        >
                          <X size={15} strokeWidth={1.75} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="btn"
                          title="Open"
                          onClick={() => {
                            void openAssetLink(link).then((res) => {
                              if (!res.ok) flashStatus(res.message ?? 'Could not open', 'error');
                            });
                          }}
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => setLinks(idx, links.filter((l) => l.id !== link.id))}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                    {link.kind === 'github_repo' ? (
                      <div className="path-field-row" style={{ marginTop: 6 }}>
                        <span className="topbar-meta" style={{ flex: 1 }}>
                          {linkDisplayTitle(link)}
                        </span>
                        <button
                          type="button"
                          className="btn"
                          title="Open"
                          onClick={() => {
                            void openAssetLink(link).then((res) => {
                              if (!res.ok) flashStatus(res.message ?? 'Could not open', 'error');
                            });
                          }}
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => setLinks(idx, links.filter((l) => l.id !== link.id))}
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <span className="topbar-meta">{linkDisplayTitle(link)}</span>
                    )}
                  </label>
                </div>
              ))}
            </div>

            <div className="toolbar" style={{ marginTop: 8, marginBottom: 0 }}>
              <button
                type="button"
                className="btn danger"
                onClick={() => onChange(rows.filter((_, i) => i !== idx))}
              >
                Remove deliverable
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
