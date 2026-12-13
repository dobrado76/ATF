import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Plus, Users } from 'lucide-react';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Participant = { employeeId: string; displayName: string; roleLabel?: string; isModerator?: boolean };
type Turn = { id: string; seq: number; kind: string; speakerId: string; speakerName: string; text: string; createdAt: string };
type AgendaItem = { id: string; title: string; status: string; order: number };
type Decision = { id: string; question: string; recommendation?: string; status: string; dissentingViews: string[] };
type ActionItem = { id: string; title: string; status: string; workSpecificationId?: string };

type Meeting = {
  id: string;
  title: string;
  purpose?: string;
  status: string;
  mode: string;
  moderatorEmployeeId: string;
  participants: Participant[];
  agenda: AgendaItem[];
  turns: Turn[];
  decisions: Decision[];
  actionItems: ActionItem[];
  openQuestions: string[];
  summary?: string;
  budget: { maxAiTurns: number; aiTurnsUsed: number; costCeilingUsd: number; costUsdUsed: number };
  templateId?: string;
};

type Employee = { id: string; name: string; title: string };
type Template = { id: string; title: string; purpose: string };

export function MeetingRoomPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [honesty, setHonesty] = useState('');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [draft, setDraft] = useState('');
  const [callOn, setCallOn] = useState('');
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDirty, setCreateDirty] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createTemplate, setCreateTemplate] = useState('technical-architecture');
  const [createParticipants, setCreateParticipants] = useState<string[]>([]);
  const transcriptEnd = useRef<HTMLDivElement | null>(null);

  const activeSpeaker = useMemo(() => meeting?.turns.at(-1)?.speakerName ?? '—', [meeting]);

  async function reloadList() {
    const listed = await window.mmg.meetingRoom.list({ limit: 40 });
    if (listed.ok) setMeetings((listed.meetings as Meeting[]) ?? []);
  }

  async function openMeeting(id: string) {
    const got = await window.mmg.meetingRoom.get(id);
    if (got.ok) setMeeting(got.meeting as Meeting);
  }

  useEffect(() => {
    void (async () => {
      const [caps, candidates] = await Promise.all([
        window.mmg.meetingRoom.capabilities(),
        window.mmg.meetingRoom.candidates(),
      ]);
      if (caps.ok) {
        setHonesty(String(caps.honesty ?? ''));
        setTemplates((caps.templates as Template[]) ?? []);
      }
      if (candidates.ok) setEmployees((candidates.employees as Employee[]) ?? []);
      await reloadList();
    })();
  }, []);

  useEffect(() => {
    transcriptEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [meeting?.turns.length]);

  async function createMeeting() {
    setBusy(true);
    try {
      const created = await window.mmg.meetingRoom.create({
        title: createTitle.trim() || undefined,
        templateId: createTemplate,
        participantEmployeeIds: createParticipants,
      });
      if (!created.ok) {
        flashStatus(String(created.message ?? 'Could not create meeting'), 'error');
        return;
      }
      const next = created.meeting as Meeting;
      setMeeting(next);
      setCreateOpen(false);
      setCreateDirty(false);
      setCreateTitle('');
      await reloadList();
      flashStatus('Meeting created', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function sendAndAdvance() {
    const text = draft.trim();
    if (!meeting || !text) return;
    setBusy(true);
    setDraft('');
    try {
      const callOnEmployeeIds = callOn.trim() ? [callOn.trim()] : undefined;
      const result = await window.mmg.meetingRoom.writeMessage({
        meetingId: meeting.id,
        text,
        kind: 'human',
        callOnEmployeeIds,
        advance: true,
      });
      if (!result.ok) {
        setDraft((current) => (current.trim() ? current : text));
        flashStatus(String(result.message ?? 'Message failed'), 'error');
        return;
      }
      setMeeting(result.meeting as Meeting);
      if (result.message) flashStatus(String(result.message), result.advanced ? 'success' : 'warning');
      await reloadList();
    } catch (error) {
      setDraft((current) => (current.trim() ? current : text));
      throw error;
    } finally {
      setBusy(false);
    }
  }

  async function advanceOnly() {
    if (!meeting) return;
    setBusy(true);
    try {
      const result = await window.mmg.meetingRoom.advance({
        meetingId: meeting.id,
        callOnEmployeeIds: callOn.trim() ? [callOn.trim()] : undefined,
      });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Advance failed'), 'error');
        return;
      }
      setMeeting(result.meeting as Meeting);
      flashStatus(String(result.message ?? 'Advanced'), 'success');
      await reloadList();
    } finally {
      setBusy(false);
    }
  }

  async function pauseOrResume() {
    if (!meeting) return;
    const status = meeting.status === 'paused' ? 'active' : 'paused';
    const result = await window.mmg.meetingRoom.setStatus(meeting.id, status);
    if (result.ok) setMeeting(result.meeting as Meeting);
  }

  async function proposeDecision() {
    if (!meeting) return;
    const question = window.prompt('Decision question?');
    if (!question?.trim()) return;
    const result = await window.mmg.meetingRoom.proposeDecision({
      meetingId: meeting.id,
      question: question.trim(),
      recommendation: window.prompt('Recommendation (optional)?') ?? undefined,
    });
    if (result.ok) {
      setMeeting(result.meeting as Meeting);
      flashStatus('Proposed decision recorded — not Decision Journal approval', 'warning');
    }
  }

  async function addAction() {
    if (!meeting) return;
    const title = window.prompt('Action item title?');
    if (!title?.trim()) return;
    const result = await window.mmg.meetingRoom.proposeAction({
      meetingId: meeting.id,
      title: title.trim(),
      accept: true,
    });
    if (result.ok) setMeeting(result.meeting as Meeting);
  }

  async function convertActions() {
    if (!meeting) return;
    setBusy(true);
    try {
      const result = await window.mmg.meetingRoom.convertActions({ meetingId: meeting.id });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Convert failed'), 'error');
        return;
      }
      setMeeting(result.meeting as Meeting);
      flashStatus(String(result.message ?? 'Converted'), 'success');
    } finally {
      setBusy(false);
    }
  }

  async function conclude() {
    if (!meeting) return;
    const summary = window.prompt('Meeting summary?', meeting.summary ?? '') ?? '';
    if (!summary.trim()) return;
    const result = await window.mmg.meetingRoom.submitSummary({
      meetingId: meeting.id,
      summary: summary.trim(),
      conclude: true,
    });
    if (result.ok) {
      setMeeting(result.meeting as Meeting);
      flashStatus('Meeting concluded', 'success');
      await reloadList();
    }
  }

  function toggleParticipant(id: string) {
    setCreateDirty(true);
    setCreateParticipants((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="page meeting-room-page">
      <PageTitle hint="Moderated multi-agent sessions with your Chief of Staff and specialists.">Meeting Room</PageTitle>

      <div className="meeting-room-layout">
        <aside className="meeting-room-sidebar panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong>Meetings</strong>
            <button
              type="button"
              className="kf-icon-btn is-accent"
              title="New meeting"
              aria-label="New meeting"
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={15} />
            </button>
          </div>
          <ul className="meeting-room-list">
            {meetings.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={meeting?.id === item.id ? 'active' : ''}
                  onClick={() => void openMeeting(item.id)}
                >
                  <span>{item.title}</span>
                  <small>{item.status}</small>
                </button>
              </li>
            ))}
            {!meetings.length ? <li className="muted">No meetings yet.</li> : null}
          </ul>
        </aside>

        <section className="meeting-room-main panel">
          {!meeting ? (
            <div className="empty-state">
              <Users size={28} />
              <p>Create a meeting and invite Cosner plus specialists into one shared session.</p>
            </div>
          ) : (
            <>
              <header className="meeting-room-header">
                <div>
                  <h2>{meeting.title}</h2>
                  <p className="muted">{meeting.purpose}</p>
                </div>
                <div className="row gap-sm">
                  <span className="chip">{meeting.status}</span>
                  <span className="chip">AI turns {meeting.budget.aiTurnsUsed}/{meeting.budget.maxAiTurns}</span>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void pauseOrResume()}>
                    {meeting.status === 'paused' ? <Play size={14} /> : <Pause size={14} />}
                    {meeting.status === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void conclude()}>
                    Conclude
                  </button>
                </div>
              </header>

              <div className="meeting-room-grid">
                <div className="meeting-room-transcript">
                  <div className="meeting-room-meta">Active speaker: <strong>{activeSpeaker}</strong></div>
                  <div className="meeting-room-turns">
                    {meeting.turns.map((turn) => (
                      <article key={turn.id} className={`meeting-turn meeting-turn-${turn.kind}`}>
                        <header>
                          <strong>{turn.speakerName}</strong>
                          <small>#{turn.seq} · {turn.kind}</small>
                        </header>
                        <p>{turn.text}</p>
                      </article>
                    ))}
                    <div ref={transcriptEnd} />
                  </div>
                  <div className="meeting-room-composer">
                    <label className="muted">
                      Call on (employee id, optional)
                      <select value={callOn} onChange={(e) => setCallOn(e.target.value)}>
                        <option value="">Moderator chooses</option>
                        {meeting.participants.map((p) => (
                          <option key={p.employeeId} value={p.employeeId}>
                            {p.displayName}{p.isModerator ? ' (mod)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={3}
                      placeholder="Address the room… Enter to send with Ctrl/Cmd"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          void sendAndAdvance();
                        }
                      }}
                    />
                    <div className="row gap-sm">
                      <button type="button" className="btn btn-primary" disabled={busy || !draft.trim()} onClick={() => void sendAndAdvance()}>
                        Speak & invite replies
                      </button>
                      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void advanceOnly()}>
                        Advance turns
                      </button>
                    </div>
                  </div>
                </div>

                <aside className="meeting-room-sidepanels">
                  <div className="panel nested">
                    <h3>Participants</h3>
                    <ul>
                      {meeting.participants.map((p) => (
                        <li key={p.employeeId}>
                          {p.displayName}
                          <small>{p.roleLabel}{p.isModerator ? ' · moderator' : ''}</small>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="panel nested">
                    <h3>Agenda</h3>
                    <ol>
                      {meeting.agenda.map((item) => (
                        <li key={item.id} className={item.status === 'active' ? 'active' : ''}>
                          {item.title} <small>({item.status})</small>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div className="panel nested">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <h3>Decisions</h3>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void proposeDecision()}>Propose</button>
                    </div>
                    <ul>
                      {meeting.decisions.map((d) => (
                        <li key={d.id}>
                          <strong>{d.question}</strong>
                          <small>{d.status}{d.recommendation ? ` · ${d.recommendation}` : ''}</small>
                          {d.dissentingViews?.length ? <small>Dissent: {d.dissentingViews.join('; ')}</small> : null}
                        </li>
                      ))}
                      {!meeting.decisions.length ? <li className="muted">None yet — proposals only.</li> : null}
                    </ul>
                  </div>
                  <div className="panel nested">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <h3>Actions</h3>
                      <div className="row gap-sm">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void addAction()}>Add</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void convertActions()}>To Work</button>
                      </div>
                    </div>
                    <ul>
                      {meeting.actionItems.map((a) => (
                        <li key={a.id}>
                          <strong>{a.title}</strong>
                          <small>{a.status}{a.workSpecificationId ? ` · ${a.workSpecificationId}` : ''}</small>
                        </li>
                      ))}
                      {!meeting.actionItems.length ? <li className="muted">None yet.</li> : null}
                    </ul>
                  </div>
                </aside>
              </div>
            </>
          )}
        </section>
      </div>

      {createOpen ? (
        <ModalBackdrop
          onClose={() => setCreateOpen(false)}
          allowBackdropDismiss={!createDirty}
          onBlockedDismiss={() => flashStatus('Finish or Cancel — the form still has unsaved fields.', 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>New meeting</h2>
            <label>
              Title
              <input
                value={createTitle}
                onChange={(e) => {
                  setCreateDirty(true);
                  setCreateTitle(e.target.value);
                }}
                placeholder="e.g. Architecture review"
              />
            </label>
            <label>
              Template
              <select
                value={createTemplate}
                onChange={(e) => {
                  setCreateDirty(true);
                  setCreateTemplate(e.target.value);
                }}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Participants</legend>
              <div className="meeting-room-participant-picker">
                {employees.map((e) => (
                  <label key={e.id} className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={createParticipants.includes(e.id)}
                      onChange={() => toggleParticipant(e.id)}
                    />
                    <span>{e.name} <small className="muted">{e.title}</small></span>
                  </label>
                ))}
                {!employees.length ? <p className="muted">No employees in this library yet.</p> : null}
              </div>
            </fieldset>
            <div className="row gap-sm" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setCreateOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void createMeeting()}>
                Create
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
