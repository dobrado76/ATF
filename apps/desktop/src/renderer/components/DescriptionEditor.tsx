import { useState } from 'react';
import Markdown from 'react-markdown';
import { flashStatus } from '../state/statusBar';

/** Editable Markdown description (`summary.md`) beside an IP or asset. */
export function DescriptionEditor({
  path,
  value,
  onSaved,
}: {
  path: string;
  value: string | null;
  onSaved: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const startEdit = () => {
    setDraft(value ?? '# Description\n\n');
    setEditing(true);
    };

  const save = async () => {
    const result = await window.mmg.entities.writeMarkdown(path, draft);
    if (result.ok) {
      onSaved(draft);
      setEditing(false);
      flashStatus('Saved description');
    } else {
      flashStatus(result.message ?? 'Save failed');
    }
  };

  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Description</h3>
        {!editing ? (
          <button type="button" className="btn primary" onClick={startEdit}>
            {value ? 'Edit' : 'Add description'}
          </button>
        ) : null}
      </div>
      {editing ? (
        <>
          <textarea
            className="description-editor-input"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="toolbar" style={{ marginTop: 8, marginBottom: 0 }}>
            <button type="button" className="btn primary" onClick={() => void save()}>
              Save
            </button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : value ? (
        <div className="markdown">
          <Markdown skipHtml>{value}</Markdown>
        </div>
      ) : (
        <p className="page-sub">No description yet.</p>
      )}
    </section>
  );
}
