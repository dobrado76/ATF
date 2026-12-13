import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { JarvisPersona } from '@mmg/domain/jarvis/personas';
import { JARVIS_VOICE_OPTIONS } from '@mmg/domain/jarvis/voice';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';

type Props = {
  open: boolean;
  personas: JarvisPersona[];
  activePersonaId: string;
  onClose: () => void;
  onUpdated: (next: { activePersonaId: string; personas: JarvisPersona[] }) => void;
};

const NEW_PERSONA_STARTER_PROMPT =
  'You are a sharp, helpful owner aide. Keep replies clear, concrete, and tailored to the current topic.';

export function JarvisPersonaModal({
  open,
  personas,
  activePersonaId,
  onClose,
  onUpdated,
}: Props) {
  const [selectedId, setSelectedId] = useState<string>(activePersonaId);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [voice, setVoice] = useState('');
  const [temperature, setTemperature] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPersona = !creating
    ? personas.find((p) => p.id === selectedId) ??
      personas.find((p) => p.id === activePersonaId) ??
      personas[0] ??
      null
    : null;

  const hydrateFromPersona = (persona: JarvisPersona) => {
    setCreating(false);
    setSelectedId(persona.id);
    setName(persona.name);
    setDescription(persona.description);
    setSystemPrompt(persona.systemPrompt);
    setVoice(persona.voice ?? '');
    setTemperature(persona.temperature !== undefined ? String(persona.temperature) : '');
    setError(null);
  };

  useEffect(() => {
    if (!open) return;
    const initial =
      personas.find((p) => p.id === activePersonaId) ?? personas[0] ?? null;
    if (initial) {
      hydrateFromPersona(initial);
    } else {
      setCreating(true);
      setName('');
      setDescription('');
      setSystemPrompt(NEW_PERSONA_STARTER_PROMPT);
      setVoice('');
      setTemperature('');
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const dirty = creating
    ? name.trim() !== '' ||
      description.trim() !== '' ||
      systemPrompt.trim() !== NEW_PERSONA_STARTER_PROMPT ||
      voice !== '' ||
      temperature.trim() !== ''
    : Boolean(
        selectedPersona &&
          (name !== selectedPersona.name ||
            description !== selectedPersona.description ||
            systemPrompt !== selectedPersona.systemPrompt ||
            voice !== (selectedPersona.voice ?? '') ||
            temperature.trim() !==
              (selectedPersona.temperature !== undefined
                ? String(selectedPersona.temperature)
                : '')),
      );

  const startCreate = () => {
    setCreating(true);
    setName('');
    setDescription('');
    setSystemPrompt(NEW_PERSONA_STARTER_PROMPT);
    setVoice('');
    setTemperature('');
    setError(null);
  };

  const applyServerResult = (
    res: {
      ok?: boolean;
      message?: string;
      activePersonaId?: string;
      personas?: JarvisPersona[];
      persona?: JarvisPersona;
    },
    selectPersona?: JarvisPersona,
  ) => {
    if (!res.ok || !Array.isArray(res.personas) || !res.activePersonaId) {
      setError(res.message ?? 'Could not update Jarvis personas.');
      return false;
    }
    onUpdated({ activePersonaId: res.activePersonaId, personas: res.personas });
    const target =
      selectPersona ??
      res.persona ??
      res.personas.find((p) => p.id === res.activePersonaId) ??
      res.personas[0];
    if (target) hydrateFromPersona(target);
    return true;
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const parsedTemp =
      temperature.trim() === '' ? null : Number(temperature.trim());
    if (parsedTemp !== null && (!Number.isFinite(parsedTemp) || parsedTemp < 0 || parsedTemp > 2)) {
      setError('Temperature must be between 0 and 2.');
      setBusy(false);
      return;
    }
    try {
      if (creating) {
        const res = (await window.mmg.jarvis.createPersona({
          name,
          description,
          systemPrompt,
          voice,
          temperature: parsedTemp,
        })) as {
          ok?: boolean;
          message?: string;
          persona?: JarvisPersona;
          activePersonaId?: string;
          personas?: JarvisPersona[];
        };
        if (applyServerResult(res, res.persona) && res.persona) {
          const activated = (await window.mmg.jarvis.setActivePersona(res.persona.id)) as {
            ok?: boolean;
            activePersonaId?: string;
            personas?: JarvisPersona[];
          };
          if (activated.ok && activated.activePersonaId && activated.personas) {
            onUpdated({
              activePersonaId: activated.activePersonaId,
              personas: activated.personas,
            });
          }
          flashStatus(`Created and activated "${res.persona.name}".`, 'info');
        }
      } else if (selectedPersona) {
        const res = (await window.mmg.jarvis.updatePersona({
          id: selectedPersona.id,
          name,
          description,
          systemPrompt,
          voice: voice || null,
          temperature: parsedTemp,
        })) as {
          ok?: boolean;
          message?: string;
          persona?: JarvisPersona;
          activePersonaId?: string;
          personas?: JarvisPersona[];
        };
        if (applyServerResult(res, res.persona)) {
          flashStatus(`Saved persona "${res.persona?.name ?? name}".`, 'info');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save persona.');
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async (personaId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = (await window.mmg.jarvis.setActivePersona(personaId)) as {
        ok?: boolean;
        message?: string;
        activePersonaId?: string;
        personas?: JarvisPersona[];
      };
      if (res.ok && res.activePersonaId && Array.isArray(res.personas)) {
        onUpdated({ activePersonaId: res.activePersonaId, personas: res.personas });
        const picked = res.personas.find((p) => p.id === personaId);
        flashStatus(`Active persona: ${picked?.name ?? personaId}.`, 'info');
      } else {
        setError(res.message ?? 'Could not switch persona.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (personaId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = (await window.mmg.jarvis.duplicatePersona(personaId)) as {
        ok?: boolean;
        message?: string;
        persona?: JarvisPersona;
        activePersonaId?: string;
        personas?: JarvisPersona[];
      };
      if (applyServerResult(res, res.persona)) {
        flashStatus(`Duplicated as "${res.persona?.name ?? 'Copy'}".`, 'info');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (personaId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = (await window.mmg.jarvis.resetPersona(personaId)) as {
        ok?: boolean;
        message?: string;
        persona?: JarvisPersona;
        activePersonaId?: string;
        personas?: JarvisPersona[];
      };
      if (applyServerResult(res, res.persona)) {
        flashStatus(`Reset "${res.persona?.name ?? personaId}" to built-in default.`, 'info');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (persona: JarvisPersona) => {
    setBusy(true);
    setError(null);
    try {
      const res = (await window.mmg.jarvis.deletePersona(persona.id)) as {
        ok?: boolean;
        message?: string;
        removed?: boolean;
        activePersonaId?: string;
        personas?: JarvisPersona[];
      };
      if (applyServerResult(res)) {
        flashStatus(`Deleted persona "${persona.name}".`, 'info');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog jarvis-persona-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Manage Jarvis personas and system prompt"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="jarvis-persona-modal-head">
          <div>
            <h3>Jarvis Personas &amp; System Prompt</h3>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              Customize how Jarvis responds in both text chat and Live voice. BCC safety &amp; HITL
              guardrails are always preserved.
            </p>
          </div>
          <div className="jarvis-persona-head-actions">
            <button
              type="button"
              className="kf-icon-btn is-primary"
              title="New custom persona"
              aria-label="New custom persona"
              disabled={busy}
              onClick={startCreate}
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              title="Close"
              aria-label="Close persona manager"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {error ? (
          <p className="jarvis-persona-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="jarvis-persona-split">
          <div className="jarvis-persona-list" role="listbox" aria-label="Saved Jarvis personas">
            {personas.map((persona) => {
              const isSelected = !creating && selectedPersona?.id === persona.id;
              const isActive = activePersonaId === persona.id;
              return (
                <button
                  key={persona.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`jarvis-persona-item${isSelected ? ' is-selected' : ''}${isActive ? ' is-active' : ''}`}
                  onClick={() => hydrateFromPersona(persona)}
                >
                  <div className="jarvis-persona-item-head">
                    <strong>{persona.name}</strong>
                    {isActive ? <span className="kf-badge">Active</span> : null}
                  </div>
                  <span className="muted jarvis-persona-item-meta">
                    {persona.isBuiltIn ? 'Built-in' : 'Custom'}
                    {persona.voice ? ` · ${persona.voice}` : ''}
                    {persona.temperature !== undefined ? ` · temp ${persona.temperature}` : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <form className="jarvis-persona-editor" onSubmit={(e) => void handleSave(e)}>
            <div className="jarvis-persona-editor-head">
              <strong>{creating ? 'New Persona' : selectedPersona?.name ?? 'Edit Persona'}</strong>
              {!creating && selectedPersona ? (
                <div className="jarvis-persona-editor-actions">
                  {activePersonaId !== selectedPersona.id ? (
                    <button
                      type="button"
                      className="kf-icon-btn is-success"
                      title="Set as active persona"
                      aria-label="Set as active persona"
                      disabled={busy}
                      onClick={() => void handleActivate(selectedPersona.id)}
                    >
                      <Check size={15} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Duplicate persona"
                    aria-label="Duplicate persona"
                    disabled={busy}
                    onClick={() => void handleDuplicate(selectedPersona.id)}
                  >
                    <Copy size={15} />
                  </button>
                  {selectedPersona.isBuiltIn ? (
                    <button
                      type="button"
                      className="kf-icon-btn is-warning"
                      title="Reset built-in persona to starter default"
                      aria-label="Reset built-in persona to starter default"
                      disabled={busy}
                      onClick={() => void handleReset(selectedPersona.id)}
                    >
                      <RotateCcw size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="kf-icon-btn is-danger"
                      title="Delete custom persona"
                      aria-label="Delete custom persona"
                      disabled={busy}
                      onClick={() => void handleDelete(selectedPersona)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ) : null}
            </div>

            <label className="form-field">
              <span>Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Board Prep Partner"
                required
              />
            </label>

            <label className="form-field">
              <span>Short description</span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="When to use this persona"
              />
            </label>

            <label className="form-field">
              <span>System prompt</span>
              <textarea
                rows={7}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="Describe Jarvis's tone, structure, and focus..."
                required
              />
            </label>

            <div className="jarvis-persona-overrides">
              <label className="form-field">
                <span>Voice override (optional)</span>
                <select value={voice} onChange={(e) => setVoice(e.target.value)}>
                  <option value="">Use Jarvis voice setting</option>
                  {JARVIS_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.gender}, {v.vibe}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Temperature (0–2, optional)</span>
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  placeholder="Default (0.3)"
                />
              </label>
            </div>

            <div className="jarvis-persona-footer">
              <button type="submit" className="btn btn-primary" disabled={busy || (!creating && !dirty)}>
                {busy ? 'Saving…' : creating ? 'Create & Activate' : 'Save Changes'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  if (creating && personas[0]) {
                    hydrateFromPersona(
                      personas.find((p) => p.id === activePersonaId) ?? personas[0],
                    );
                  } else {
                    onClose();
                  }
                }}
              >
                {creating ? 'Cancel' : 'Close'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalBackdrop>
  );
}
