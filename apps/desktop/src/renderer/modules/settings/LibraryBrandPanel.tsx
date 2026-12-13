import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_TERMS,
  LIBRARY_MODULES,
  emptyLibraryProfile,
  type BrandTexture,
  type BrandTypography,
  type LibraryProfile,
  type ThemePreference,
} from '@mmg/domain/libraryProfile';
import type { LibraryProfileImageKind } from '../../../shared/contracts';
import { hasMmg } from '../../mmg/api';
import { useAppStore } from '../../state/appStore';
import { useLibraryProfile } from '../../state/libraryProfile';
import { flashStatus } from '../../state/statusBar';

const TYPOGRAPHY_OPTIONS: Array<{ id: BrandTypography; label: string }> = [
  { id: 'default', label: 'Default' },
  { id: 'humanist', label: 'Humanist' },
  { id: 'geometric', label: 'Geometric' },
  { id: 'serif', label: 'Serif' },
  { id: 'technical', label: 'Technical' },
];

const TEXTURE_OPTIONS: Array<{ id: BrandTexture; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'grain', label: 'Grain' },
  { id: 'grid', label: 'Grid' },
  { id: 'contour', label: 'Contour' },
];

const IMAGE_FIELDS: Array<{ kind: LibraryProfileImageKind; label: string; hint: string }> = [
  { kind: 'logo', label: 'Logo (dark surfaces)', hint: 'Header mark on dark mode' },
  { kind: 'logoLight', label: 'Logo (light surfaces)', hint: 'Falls back to dark logo when empty' },
  { kind: 'icon', label: 'Icon', hint: 'Square mark for library lists' },
  { kind: 'banner', label: 'Banner', hint: 'Wide dashboard header image' },
];

function cloneProfile(profile: LibraryProfile | null | undefined): LibraryProfile {
  const base = profile ?? emptyLibraryProfile();
  return {
    ...emptyLibraryProfile(),
    ...structuredClone(base),
    $schema: emptyLibraryProfile().$schema,
    schemaVersion: '1.0.0',
  };
}

function ColorField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const hex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#888888';
  return (
    <label className="form-field">
      <span>{label}</span>
      <div className="path-field-row" style={{ alignItems: 'center' }}>
        <input
          type="color"
          value={hex}
          disabled={disabled}
          aria-label={`${label} colour picker`}
          onChange={(event) => onChange(event.target.value.toLowerCase())}
          style={{ width: 44, height: 32, padding: 2, cursor: disabled ? 'default' : 'pointer' }}
        />
        <input
          value={value}
          disabled={disabled}
          spellCheck={false}
          placeholder="#rrggbb"
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </label>
  );
}

export function LibraryBrandPanel({ disabled }: { disabled?: boolean }) {
  const status = useAppStore((s) => s.status);
  const dto = useLibraryProfile((s) => s.dto);
  const replace = useLibraryProfile((s) => s.replace);
  const libraryOpen = !!(status?.open && status.libraryId);
  const [draft, setDraft] = useState<LibraryProfile>(() => cloneProfile(dto?.profile));
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (dirty) return;
    setDraft(cloneProfile(dto?.profile));
  }, [dto, dirty]);

  const editableModules = useMemo(
    () =>
      LIBRARY_MODULES.filter(
        (module) => !module.chromeOnly && (!module.demoOnly || !!dto?.demo),
      ),
    [dto?.demo],
  );

  const visibleSet = useMemo(() => {
    const listed = draft.navigation.visibleModules;
    if (!listed) return new Set(editableModules.map((module) => module.id));
    return new Set(listed);
  }, [draft.navigation.visibleModules, editableModules]);

  if (!libraryOpen) {
    return (
      <section className="panel panel-titled" style={{ marginBottom: 16 }}>
        <div className="panel-titlebar">
          <h3>Library brand &amp; sidebar</h3>
        </div>
        <div className="panel-titled-body">
          <p className="page-sub" style={{ marginTop: 0, marginBottom: 0 }}>
            Open a library to edit its colours, logos, default appearance, and which modules appear in the sidebar.
          </p>
        </div>
      </section>
    );
  }

  const patchIdentity = (patch: Partial<LibraryProfile['identity']>) => {
    setDirty(true);
    setDraft((current) => ({ ...current, identity: { ...current.identity, ...patch } }));
  };

  const patchPalette = (patch: Partial<NonNullable<LibraryProfile['identity']['palette']>>) => {
    setDirty(true);
    setDraft((current) => ({
      ...current,
      identity: {
        ...current.identity,
        palette: { ...current.identity.palette, ...patch },
      },
    }));
  };

  const setModuleVisible = (moduleId: string, visible: boolean) => {
    setDirty(true);
    setDraft((current) => {
      const available = editableModules.map((module) => module.id);
      const base = current.navigation.visibleModules ?? available;
      const next = visible
        ? [...base.filter((id) => id !== moduleId), moduleId]
        : base.filter((id) => id !== moduleId);
      const required = editableModules.filter((module) => module.required).map((module) => module.id);
      const withRequired = [...new Set([...next, ...required])];
      return {
        ...current,
        navigation: { ...current.navigation, visibleModules: withRequired },
      };
    });
  };

  const setModuleLabel = (termKey: string, label: string) => {
    setDirty(true);
    setDraft((current) => {
      const terminology = { ...current.terminology };
      const trimmed = label.trim();
      if (!trimmed || trimmed === (DEFAULT_TERMS[termKey] ?? termKey)) delete terminology[termKey];
      else terminology[termKey] = trimmed.slice(0, 48);
      return { ...current, terminology };
    });
  };

  const save = async () => {
    if (!hasMmg() || !window.mmg.libraryProfile) {
      flashStatus('Backend unavailable — restart the desktop app.', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.libraryProfile.save(draft);
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      replace(result.profile);
      setDraft(cloneProfile(result.profile.profile));
      setDirty(false);
      flashStatus('Library brand saved.', 'success');
    } catch (error) {
      flashStatus(error instanceof Error ? error.message : 'Could not save library brand.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const importImage = async (kind: LibraryProfileImageKind) => {
    if (!hasMmg() || !window.mmg.libraryProfile) {
      flashStatus('Backend unavailable — restart the desktop app.', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.libraryProfile.importImage(kind);
      if (!result.ok) {
        if (!result.cancelled) flashStatus(result.message, 'error');
        return;
      }
      replace(result.profile);
      setDraft(cloneProfile(result.profile.profile));
      setDirty(false);
      flashStatus(`${kind} imported.`, 'success');
    } catch (error) {
      flashStatus(error instanceof Error ? error.message : 'Could not import image.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const identity = draft.identity;
  const palette = identity.palette ?? {};
  const assets = dto?.assets ?? {};
  const locked = disabled || busy;

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }} data-pasd-target="settings.library.brand">
      <div className="panel-titlebar">
        <h3>Library brand &amp; sidebar</h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Stored in this library’s <code>library-profile.json</code>. Dark and Light keep separate accents and
          surfaces. Appearance Dark / Light always chooses the active mode; the default below only applies when
          the library opens. Hiding a module removes it from the sidebar only — routes and agent tools stay available.
        </p>

        <div className="toolbar" style={{ marginBottom: 12 }}>
          <button type="button" className="btn primary" disabled={locked || !dirty} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save brand'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={locked || !dirty}
            onClick={() => {
              setDraft(cloneProfile(dto?.profile));
              setDirty(false);
            }}
          >
            Discard
          </button>
        </div>

        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <label className="form-field">
            <span>Display name</span>
            <input
              value={identity.displayName ?? ''}
              disabled={locked}
              onChange={(event) => patchIdentity({ displayName: event.target.value || undefined })}
            />
          </label>
          <label className="form-field">
            <span>Organisation</span>
            <input
              value={identity.organisationName ?? ''}
              disabled={locked}
              onChange={(event) => patchIdentity({ organisationName: event.target.value || undefined })}
            />
          </label>
          <label className="form-field">
            <span>Default appearance on open</span>
            <select
              value={identity.themePreference ?? ''}
              disabled={locked}
              onChange={(event) => {
                const value = event.target.value as ThemePreference | '';
                patchIdentity({ themePreference: value === 'dark' || value === 'light' ? value : undefined });
              }}
            >
              <option value="">Use Settings theme</option>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </label>
          <label className="form-field">
            <span>Typography</span>
            <select
              value={identity.typography ?? 'default'}
              disabled={locked}
              onChange={(event) =>
                patchIdentity({ typography: event.target.value as BrandTypography })
              }
            >
              {TYPOGRAPHY_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Texture</span>
            <select
              value={identity.texture ?? 'none'}
              disabled={locked}
              onChange={(event) => patchIdentity({ texture: event.target.value as BrandTexture })}
            >
              {TEXTURE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <h4 style={{ margin: '16px 0 8px' }}>Shared colours</h4>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <ColorField
            label="Accent (fallback)"
            value={identity.accentColor ?? ''}
            disabled={locked}
            onChange={(accentColor) => patchIdentity({ accentColor: accentColor || undefined })}
          />
          <ColorField
            label="Secondary (fallback)"
            value={identity.secondaryColor ?? ''}
            disabled={locked}
            onChange={(secondaryColor) => patchIdentity({ secondaryColor: secondaryColor || undefined })}
          />
        </div>

        <h4 style={{ margin: '16px 0 8px' }}>Dark mode</h4>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <ColorField
            label="Accent"
            value={identity.accentColorDark ?? identity.accentColor ?? ''}
            disabled={locked}
            onChange={(accentColorDark) => patchIdentity({ accentColorDark: accentColorDark || undefined })}
          />
          <ColorField
            label="Secondary"
            value={identity.secondaryColorDark ?? identity.secondaryColor ?? ''}
            disabled={locked}
            onChange={(secondaryColorDark) => patchIdentity({ secondaryColorDark: secondaryColorDark || undefined })}
          />
          <ColorField
            label="Surface"
            value={palette.surfaceDark ?? ''}
            disabled={locked}
            onChange={(surfaceDark) => patchPalette({ surfaceDark: surfaceDark || undefined })}
          />
        </div>

        <h4 style={{ margin: '16px 0 8px' }}>Light mode</h4>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <ColorField
            label="Accent"
            value={identity.accentColorLight ?? identity.accentColor ?? ''}
            disabled={locked}
            onChange={(accentColorLight) => patchIdentity({ accentColorLight: accentColorLight || undefined })}
          />
          <ColorField
            label="Secondary"
            value={identity.secondaryColorLight ?? identity.secondaryColor ?? ''}
            disabled={locked}
            onChange={(secondaryColorLight) =>
              patchIdentity({ secondaryColorLight: secondaryColorLight || undefined })
            }
          />
          <ColorField
            label="Surface"
            value={palette.surfaceLight ?? ''}
            disabled={locked}
            onChange={(surfaceLight) => patchPalette({ surfaceLight: surfaceLight || undefined })}
          />
        </div>

        <h4 style={{ margin: '16px 0 8px' }}>Logos &amp; icons</h4>
        <div style={{ display: 'grid', gap: 12 }}>
          {IMAGE_FIELDS.map((field) => (
            <div key={field.kind} className="about-card-row" style={{ alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{field.label}</strong>
                <p className="page-sub" style={{ margin: '4px 0 0' }}>
                  {field.hint}
                  {identity[field.kind] ? (
                    <>
                      {' '}
                      · <code>{identity[field.kind]}</code>
                    </>
                  ) : (
                    ' · none'
                  )}
                </p>
              </div>
              {assets[field.kind] ? (
                <img
                  src={assets[field.kind]}
                  alt=""
                  style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: 6 }}
                />
              ) : null}
              <button
                type="button"
                className="btn"
                disabled={locked}
                onClick={() => void importImage(field.kind)}
              >
                Import…
              </button>
            </div>
          ))}
        </div>

        <h4 style={{ margin: '16px 0 8px' }}>Sidebar modules</h4>
        <p className="page-sub" style={{ marginTop: 0 }}>
          Untick to hide from the sidebar. The product name (left) is fixed for help and support; the
          field is an optional display title for this library only.
        </p>
        <ul className="daily-checks-domains-list brand-sidebar-modules" style={{ marginBottom: 0 }}>
          {editableModules.map((module) => {
            const invariant = DEFAULT_TERMS[module.termKey] ?? module.id;
            const custom = draft.terminology[module.termKey] ?? '';
            const checked = module.required || visibleSet.has(module.id);
            return (
              <li key={module.id}>
                <input
                  type="checkbox"
                  className="brand-module-visible"
                  checked={checked}
                  disabled={locked || module.required}
                  title={
                    module.required
                      ? `${invariant} stays in the product chrome`
                      : checked
                        ? `Hide ${invariant} from the sidebar`
                        : `Show ${invariant} in the sidebar`
                  }
                  aria-label={
                    module.required
                      ? `${invariant} stays visible`
                      : checked
                        ? `Hide ${invariant} from the sidebar`
                        : `Show ${invariant} in the sidebar`
                  }
                  onChange={(event) => setModuleVisible(module.id, event.target.checked)}
                />
                <span
                  className="brand-module-invariant"
                  title={`Product name used in help and support (${module.termKey})`}
                >
                  {invariant}
                </span>
                <input
                  type="text"
                  value={custom}
                  disabled={locked}
                  placeholder={invariant}
                  aria-label={`Display title for ${invariant}`}
                  onChange={(event) => setModuleLabel(module.termKey, event.target.value)}
                />
              </li>
            );
          })}
        </ul>

        {dto?.issues?.length ? (
          <p className="page-sub" style={{ marginTop: 12, marginBottom: 0 }}>
            Profile notes: {dto.issues.map((issue) => issue.message).join(' · ')}
          </p>
        ) : null}
      </div>
    </section>
  );
}
