import { useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, Upload } from 'lucide-react';
import { flashStatus } from '../../state/statusBar';

type OutputKey = 'audio_overview' | 'video_overview' | 'infographic';

type DocOption = { id: string; title: string };

type PackageRow = {
  id: string;
  title: string;
  status: string;
  composedPrompt: string;
  childJobs: Array<{ id: string; outputType: string; status: string; userActionRequired?: string }>;
};

const OUTPUTS: Array<{ id: OutputKey; label: string }> = [
  { id: 'audio_overview', label: 'Two-presenter podcast' },
  { id: 'video_overview', label: 'Video explainer' },
  { id: 'infographic', label: 'Research infographic' },
];

const AUDIENCES = [
  { id: 'general_public', label: 'General public' },
  { id: 'educated_non_specialists', label: 'Educated non-specialists' },
  { id: 'scientific_researcher', label: 'Scientific / academic audience' },
  { id: 'executive', label: 'Executive audience' },
];

const DEPTHS = [
  { id: 'concise', label: 'Concise' },
  { id: 'standard', label: 'Standard' },
  { id: 'detailed', label: 'Detailed' },
];

export function NotebookLmStudioPanel() {
  const [honesty, setHonesty] = useState('');
  const [studioUrl, setStudioUrl] = useState('https://notebooklm.google.com/');
  const [outputs, setOutputs] = useState<Record<OutputKey, boolean>>({
    audio_overview: true,
    video_overview: true,
    infographic: true,
  });
  const [audience, setAudience] = useState('educated_non_specialists');
  const [depth, setDepth] = useState('detailed');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceDocId, setSourceDocId] = useState('');
  const [docs, setDocs] = useState<DocOption[]>([]);
  const [preview, setPreview] = useState('');
  const [packageId, setPackageId] = useState<string | null>(null);
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [extraInstructions, setExtraInstructions] = useState('');

  const selectedOutputs = useMemo(
    () => OUTPUTS.filter((item) => outputs[item.id]).map((item) => item.id),
    [outputs],
  );

  async function reloadPackages() {
    const listed = await window.mmg.notebookLm.listPackages({ limit: 20 });
    if (listed.ok) setPackages((listed.packages as PackageRow[]) ?? []);
  }

  useEffect(() => {
    void (async () => {
      const [caps, compiled, catalogue] = await Promise.all([
        window.mmg.notebookLm.capabilities(),
        window.mmg.notebookLm.compilePrompt({
          presetId: 'research-to-media-package',
          audience,
          depth,
          outputTypes: selectedOutputs,
        }),
        window.mmg.documents.get(),
      ]);
      if (caps.ok) {
        setHonesty(String(caps.honesty ?? ''));
        setStudioUrl(String(caps.studioUrl ?? studioUrl));
      }
      if (compiled.ok) setPreview(String(compiled.prompt ?? ''));
      if (catalogue && typeof catalogue === 'object') {
        const categories = (catalogue as { categories?: Array<{ entries?: Array<{ id?: string; title?: string; name?: string }> }> }).categories ?? [];
        const options: DocOption[] = [];
        for (const category of categories) {
          for (const entry of category.entries ?? []) {
            if (entry?.id && (entry.title || entry.name)) {
              options.push({ id: entry.id, title: String(entry.title || entry.name) });
            }
          }
        }
        setDocs(options.slice(0, 200));
      }
      await reloadPackages();
    })();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void window.mmg.notebookLm.compilePrompt({
        presetId: 'research-to-media-package',
        audience,
        depth,
        outputTypes: selectedOutputs,
        additionalInstructions: extraInstructions || undefined,
      }).then((compiled) => {
        if (compiled.ok) setPreview(String(compiled.prompt ?? ''));
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [audience, depth, selectedOutputs, extraInstructions]);

  async function prepareAndCopy() {
    if (!selectedOutputs.length) {
      flashStatus('Select at least one output.', 'warning');
      return;
    }
    const title = sourceTitle.trim() || docs.find((d) => d.id === sourceDocId)?.title || 'Research source';
    if (!sourceDocId && !sourceTitle.trim()) {
      flashStatus('Choose or name an authoritative source first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const prepared = await window.mmg.notebookLm.preparePackage({
        title: `Research-to-Media — ${title}`,
        presetId: 'research-to-media-package',
        audience,
        depth,
        outputTypes: selectedOutputs,
        additionalInstructions: extraInstructions || undefined,
        sources: [{
          title,
          role: 'authoritative',
          originKind: 'document',
          documentId: sourceDocId || undefined,
        }],
      });
      if (!prepared.ok) {
        flashStatus(String(prepared.message ?? 'Could not prepare package.'), 'error');
        return;
      }
      const pkg = prepared.package as PackageRow;
      setPackageId(pkg.id);
      setPreview(String((prepared.package as { composedPrompt?: string }).composedPrompt ?? preview));
      await navigator.clipboard.writeText(String((prepared.package as { composedPrompt?: string }).composedPrompt ?? preview));
      flashStatus('Package prepared. Prompt copied — handoff still required in NotebookLM.', 'success');
      await reloadPackages();
    } finally {
      setBusy(false);
    }
  }

  async function openHandoff() {
    if (!packageId) {
      flashStatus('Prepare a package first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const handoff = await window.mmg.notebookLm.prepareHandoff({ packageId, openBrowser: true });
      if (!handoff.ok) {
        flashStatus(String(handoff.message ?? 'Handoff failed.'), 'error');
        return;
      }
      flashStatus(String(handoff.honesty ?? 'Complete generation in NotebookLM, then import.'), 'warning');
      await reloadPackages();
    } finally {
      setBusy(false);
    }
  }

  async function importForJob(pkgId: string, childJobId: string, outputType: string) {
    setBusy(true);
    try {
      const paths = await window.mmg.shell.pickFiles({
        title: `Import NotebookLM ${outputType.replace(/_/g, ' ')}`,
        filters: [{ name: 'Media', extensions: ['mp3', 'wav', 'm4a', 'mp4', 'webm', 'png', 'jpg', 'jpeg', 'webp', 'pdf'] }],
      });
      const absolutePath = paths?.[0];
      if (!absolutePath) {
        flashStatus('No file selected.', 'warning');
        return;
      }
      const result = await window.mmg.notebookLm.importOutput({
        packageId: pkgId,
        childJobId,
        outputType,
        absolutePath,
      });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Import failed.'), 'error');
        return;
      }
      flashStatus('Imported into Media Manager with NotebookLM provenance.', 'success');
      await reloadPackages();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notebooklm-studio">
      <header className="notebooklm-studio__intro">
        <h2>Research-to-Media Package</h2>
        <p>Example production setup for an MMG research paper. MCC prepares sources and prompts; NotebookLM generates; imports return here.</p>
        {honesty ? <p className="notebooklm-studio__honesty">{honesty}</p> : null}
      </header>

      <div className="notebooklm-studio__card">
        <label className="notebooklm-studio__field">
          <span>Authoritative source</span>
          <select
            value={sourceDocId}
            onChange={(event) => {
              const id = event.target.value;
              setSourceDocId(id);
              const match = docs.find((d) => d.id === id);
              if (match) setSourceTitle(match.title);
            }}
          >
            <option value="">Select a document…</option>
            {docs.map((doc) => (
              <option key={doc.id} value={doc.id}>{doc.title}</option>
            ))}
          </select>
          <input
            value={sourceTitle}
            onChange={(event) => setSourceTitle(event.target.value)}
            placeholder="Or type source title"
            aria-label="Source title"
          />
        </label>

        <fieldset className="notebooklm-studio__fieldset">
          <legend>Outputs</legend>
          {OUTPUTS.map((item) => (
            <label key={item.id} className="notebooklm-studio__check">
              <input
                type="checkbox"
                checked={outputs[item.id]}
                onChange={(event) => setOutputs((prev) => ({ ...prev, [item.id]: event.target.checked }))}
              />
              {item.label}
            </label>
          ))}
        </fieldset>

        <fieldset className="notebooklm-studio__fieldset">
          <legend>Target audience</legend>
          {AUDIENCES.map((item) => (
            <label key={item.id} className="notebooklm-studio__check">
              <input
                type="radio"
                name="notebooklm-audience"
                checked={audience === item.id}
                onChange={() => setAudience(item.id)}
              />
              {item.label}
            </label>
          ))}
        </fieldset>

        <div className="notebooklm-studio__depth" role="group" aria-label="Depth">
          {DEPTHS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={depth === item.id ? 'active' : ''}
              onClick={() => setDepth(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label className="notebooklm-studio__field">
          <span>Preview of production direction</span>
          <textarea readOnly value={preview} rows={5} />
        </label>

        <button type="button" className="btn ghost" onClick={() => setAdvancedOpen((v) => !v)}>
          {advancedOpen ? 'Hide' : 'Show'} advanced instructions
        </button>
        {advancedOpen ? (
          <label className="notebooklm-studio__field">
            <span>Additional instructions</span>
            <textarea
              value={extraInstructions}
              onChange={(event) => setExtraInstructions(event.target.value)}
              rows={3}
              placeholder="Terminology policy, excluded topics, brand notes…"
            />
          </label>
        ) : null}

        <div className="notebooklm-studio__actions">
          <button type="button" className="btn primary notebooklm-studio__primary" disabled={busy} onClick={() => void prepareAndCopy()}>
            <Copy size={14} aria-hidden /> Copy request for Cosner
          </button>
          <button type="button" className="btn" disabled={busy || !packageId} onClick={() => void openHandoff()}>
            <ExternalLink size={14} aria-hidden /> Open NotebookLM handoff
          </button>
        </div>
      </div>

      <section className="notebooklm-studio__jobs">
        <h3>Production packages</h3>
        {packages.length === 0 ? (
          <p className="empty">No NotebookLM packages yet.</p>
        ) : (
          packages.map((pkg) => (
            <article key={pkg.id} className="notebooklm-studio__job">
              <header>
                <strong>{pkg.title}</strong>
                <span>{pkg.status}</span>
              </header>
              <ul>
                {pkg.childJobs.map((child) => (
                  <li key={child.id}>
                    <span>{child.outputType.replace(/_/g, ' ')} — {child.status}</span>
                    {(child.status === 'awaiting_user_action' || child.status === 'ready' || child.status === 'ready_for_import') ? (
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => void importForJob(pkg.id, child.id, child.outputType)}
                      >
                        <Upload size={12} aria-hidden /> Import
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </article>
          ))
        )}
        <p className="notebooklm-studio__footnote">
          Assisted Studio workflow. Opening {studioUrl.replace(/^https:\/\//, '')} does not mark jobs complete.
        </p>
      </section>
    </div>
  );
}
