import { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Save, Trash2, Unlink } from 'lucide-react';
import type { TelegramStatusDto } from '../../../shared/contracts';
import { hasMmg } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

const EMPTY: TelegramStatusDto = {
  enabled: false,
  tokenConfigured: false,
  encryptionAvailable: true,
  polling: 'stopped',
  bot: null,
  owner: null,
  pairing: null,
  libraries: [],
  conversations: [],
  defaultLibraryId: null,
  defaultConversationId: null,
  notifications: { completed: false, failed: false, approvals: false },
  message: '',
  held: [],
  uncertain: [],
};

export function TelegramPanel({ backendMissing }: { backendMissing: boolean }) {
  const [status, setStatus] = useState<TelegramStatusDto>(EMPTY);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    if (backendMissing || !hasMmg() || !window.mmg.telegram) return;
    void window.mmg.telegram.status().then(setStatus).catch(() => undefined);
  };

  useEffect(() => {
    refresh();
  }, [backendMissing]);

  const apply = (next: TelegramStatusDto, message?: string, ok = true) => {
    setStatus(next);
    if (message) flashStatus(message, ok ? 'success' : 'warning');
  };

  return (
    <section className="panel panel-titled">
      <div className="panel-titlebar">
        <h3>Telegram</h3>
        <label className="checkbox-row" style={{ fontSize: 12 }}>
          <input
            type="checkbox"
            checked={status.enabled}
            disabled={backendMissing || busy}
            onChange={(event) => {
              setBusy(true);
              void window.mmg.telegram.setEnabled(event.target.checked)
                .then((next) => apply(next, next.enabled ? 'Telegram is on.' : 'Telegram is off.'))
                .finally(() => setBusy(false));
            }}
          />
          Enable Telegram
        </label>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          The home MMG polls Telegram over outbound HTTPS. A laptop does not poll because a home library is open. The bot token stays in encrypted storage on this computer.
        </p>
        <div className="marketing-connection-summary">
          <span className={`kf-badge${status.enabled && status.bot ? ' is-ok' : ''}`}>{status.message || 'Telegram is off.'}</span>
          {status.bot ? <span className="kf-badge is-accent">@{status.bot.username} ({status.bot.id})</span> : null}
          {status.owner ? (
            <span className="kf-badge">Paired: {status.owner.label} (chat {status.owner.chatId})</span>
          ) : (
            <span className="kf-badge">No Telegram account paired</span>
          )}
        </div>

        <div className="settings-inline-row">
          <label className="form-field">
            <span>Bot token</span>
            <input
              type="password"
              value={token}
              disabled={backendMissing || busy}
              autoComplete="off"
              spellCheck={false}
              placeholder={status.tokenConfigured ? 'A token is saved. Enter a new one to replace it.' : 'From BotFather'}
              onChange={(event) => setToken(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="kf-icon-btn is-accent"
            title="Save bot token"
            aria-label="Save token"
            disabled={backendMissing || busy || !token.trim()}
            onClick={() => {
              setBusy(true);
              void window.mmg.telegram.setToken(token.trim())
                .then((result) => {
                  apply(result.status, result.message, result.ok);
                  if (result.ok) setToken('');
                })
                .finally(() => setBusy(false));
            }}
          >
            <Save size={15} />
          </button>
          <button
            type="button"
            className="kf-icon-btn is-ok"
            title="Test Telegram bot connection"
            aria-label="Test connection"
            disabled={backendMissing || busy || (!status.tokenConfigured && !token.trim())}
            onClick={() => {
              setBusy(true);
              void window.mmg.telegram.test(token.trim() || undefined)
                .then((result) => apply(result.status, result.message, result.ok))
                .finally(() => setBusy(false));
            }}
          >
            <CheckCircle2 size={15} />
          </button>
          <button
            type="button"
            className="kf-icon-btn is-danger"
            title="Remove saved bot token"
            aria-label="Remove token"
            disabled={backendMissing || busy || !status.tokenConfigured}
            onClick={() => {
              setBusy(true);
              void window.mmg.telegram.clearToken().then((next) => apply(next, 'Token removed.')).finally(() => setBusy(false));
            }}
          >
            <Trash2 size={15} />
          </button>
          <button
            type="button"
            className="btn"
            disabled={backendMissing || busy || !status.bot}
            onClick={() => {
              setBusy(true);
              void window.mmg.telegram.beginPairing()
                .then((result) => apply(result.status, result.message, result.ok))
                .finally(() => setBusy(false));
            }}
          >
            <Link2 size={14} /> Pair account
          </button>
          {status.owner ? (
            <button
              type="button"
              className="kf-icon-btn is-warn"
              title="Disconnect paired Telegram account"
              aria-label="Disconnect"
              disabled={backendMissing || busy}
              onClick={() => {
                setBusy(true);
                void window.mmg.telegram.revoke().then((next) => apply(next, 'Telegram account disconnected.')).finally(() => setBusy(false));
              }}
            >
              <Unlink size={15} />
            </button>
          ) : null}
        </div>
        {status.pairing?.link ? (
          <p className="page-sub">
            Open this once, within 10 minutes:{' '}
            <a href={status.pairing.link} target="_blank" rel="noreferrer">{status.pairing.link}</a>
          </p>
        ) : null}
        {status.pairing?.pending ? (
          <div className="toolbar">
            <span>Confirm {status.pairing.pending.label}, chat {status.pairing.pending.chatId}.</span>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void window.mmg.telegram.confirmPairing()
                  .then((result) => apply(result.status, result.message, result.ok))
                  .finally(() => setBusy(false));
              }}
            >
              Confirm pairing
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void window.mmg.telegram.rejectPairing().then((next) => apply(next, 'Pairing rejected.')).finally(() => setBusy(false));
              }}
            >
              Reject
            </button>
          </div>
        ) : null}
        <div className="settings-grid-2">
          <label className="form-field">
            <span>Default library</span>
            <select
              value={status.defaultLibraryId ?? ''}
              disabled={backendMissing || busy}
              onChange={(event) => {
                const libraryId = event.target.value || null;
                void window.mmg.telegram.setDefaults({ libraryId }).then(setStatus);
              }}
            >
              <option value="">Choose a library</option>
              {status.libraries.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Default CTO conversation</span>
            <select
              value={status.defaultConversationId ?? ''}
              disabled={backendMissing || busy || !status.defaultLibraryId}
              onChange={(event) => {
                const conversationId = event.target.value || null;
                void window.mmg.telegram.setDefaults({ conversationId }).then(setStatus);
              }}
            >
              <option value="">Choose a conversation</option>
              {status.conversations.map((item) => (
                <option key={item.id} value={item.id}>{item.title}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="settings-check-group">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={status.notifications.completed}
              disabled={backendMissing}
              onChange={(event) => void window.mmg.telegram.setNotifications({ completed: event.target.checked }).then(setStatus)}
            />
            Notify when a task is completed
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={status.notifications.failed}
              disabled={backendMissing}
              onChange={(event) => void window.mmg.telegram.setNotifications({ failed: event.target.checked }).then(setStatus)}
            />
            Notify when a task fails
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={status.notifications.approvals}
              disabled={backendMissing}
              onChange={(event) => void window.mmg.telegram.setNotifications({ approvals: event.target.checked }).then(setStatus)}
            />
            Notify when a review is waiting (approve / discard buttons)
          </label>
        </div>
        {status.uncertain.length ? (
          <div>
            <p>These requests were in progress when MMG stopped. They were not run again. Send the message from Telegram if you still want it done.</p>
            <ul>
              {status.uncertain.map((item) => (
                <li key={item.updateId}>{item.at}: {item.summary}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {status.held.length ? (
          <p className="muted">
            {status.held.length} held Telegram message{status.held.length === 1 ? '' : 's'} waiting for review in Workforce Chat.
          </p>
        ) : null}
      </div>
    </section>
  );
}
