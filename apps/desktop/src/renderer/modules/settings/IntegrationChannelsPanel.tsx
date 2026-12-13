import { useEffect, useState } from 'react';
import { MARKETING_CHANNELS, labelForMarketingChannel } from '@mmg/schemas';
import { isDestinationKey, mapBufferServiceToMarketingChannel } from '@mmg/domain/marketing/bufferTransport';
import type { IntegrationChannel, MarketingBufferStatusDto, PublicPublishingAccountDto } from '../../../shared/contracts';
import { normalizeIntegrationChannels } from '../../../shared/contracts';
import { flashStatus } from '../../state/statusBar';
import { publishBufferStatus, subscribeBufferStatus } from './bufferStatusSync';

const PLATFORMS = MARKETING_CHANNELS.filter((channel) => channel !== 'mmg_website');

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function providerChoices(platform: string): Array<{ id: string; label: string }> {
  const choices = [{ id: 'buffer', label: 'Buffer' }, { id: 'manual', label: 'Manual' }];
  if (platform === 'bluesky') choices.push({ id: 'bluesky', label: 'Bluesky' });
  if (platform === 'mastodon') choices.push({ id: 'mastodon', label: 'Mastodon' });
  if (platform === 'linkedin') choices.push({ id: 'linkedin', label: 'LinkedIn personal' });
  if (platform === 'threads') choices.push({ id: 'threads', label: 'Threads' });
  if (platform === 'instagram') choices.push({ id: 'instagram', label: 'Instagram professional' });
  choices.push({ id: 'none', label: 'No publisher' });
  return choices;
}

export function IntegrationChannelsPanel({
  channels,
  mediumTokenConfigured,
  backendMissing,
  onChannels,
  onMediumConfigured,
}: {
  channels: IntegrationChannel[];
  mediumTokenConfigured: boolean;
  backendMissing: boolean;
  onChannels(next: IntegrationChannel[], save: boolean): void;
  onMediumConfigured(configured: boolean): void;
}) {
  const [buffer, setBuffer] = useState<MarketingBufferStatusDto | null>(null);
  const [accounts, setAccounts] = useState<PublicPublishingAccountDto[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [mediumToken, setMediumToken] = useState('');
  const [secrets, setSecrets] = useState<Record<string, { identifier: string; secret: string; authorUrn: string }>>({});
  const [busy, setBusy] = useState(false);

  const applyBuffer = (next: MarketingBufferStatusDto) => {
    if (!Array.isArray(next.channels) || !Array.isArray(next.mappings)) return;
    setBuffer(next);
    publishBufferStatus(next);
  };

  useEffect(() => subscribeBufferStatus((next) => {
    if (Array.isArray(next.channels) && Array.isArray(next.mappings)) setBuffer(next);
  }), []);

  useEffect(() => {
    if (backendMissing) return;
    void window.mmg.marketing.bufferStatus().then((next) => {
      if (next && Array.isArray(next.channels) && Array.isArray(next.mappings)) setBuffer(next);
    });
    void window.mmg.marketing.listPublishingAccounts().then((next) => {
      setAccounts(Array.isArray(next) ? next : []);
    });
  }, [backendMissing]);

  const replace = (index: number, patch: Partial<IntegrationChannel>, save: boolean) => {
    const next = channels.map((channel, itemIndex) => itemIndex === index ? { ...channel, ...patch } : channel);
    onChannels(save ? normalizeIntegrationChannels(next) : next, save);
  };

  const mapAccount = async (channel: IntegrationChannel, index: number) => {
    const bufferChannelId = choice[channel.id];
    const remote = buffer?.channels.find((item) => item.id === bufferChannelId);
    if (!remote) return;
    const destinationKey = channel.destinationKey && isDestinationKey(channel.destinationKey)
      ? channel.destinationKey
      : slug(`${channel.platform}-${remote.displayName}`);
    if (!destinationKey || !isDestinationKey(destinationKey)) {
      flashStatus('Destination key must use lowercase letters, numbers, and single hyphens.', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.marketing.mapBufferDestination({
        destinationKey,
        channel: channel.platform,
        bufferChannelId,
        label: remote.displayName,
      });
      if (result.status && Array.isArray(result.status.channels)) applyBuffer(result.status);
      if (result.ok) replace(index, { providerId: 'buffer', destinationKey }, true);
      flashStatus(result.message ?? (result.ok ? 'Buffer account saved.' : 'Buffer account was not saved.'), result.ok ? 'success' : 'error');
    } finally {
      setBusy(false);
    }
  };

  const unmapAccount = async (channel: IntegrationChannel, index: number) => {
    if (!channel.destinationKey) return;
    setBusy(true);
    try {
      const result = await window.mmg.marketing.unmapBufferDestination(channel.destinationKey);
      if (result.status && Array.isArray(result.status.channels)) applyBuffer(result.status);
      if (result.ok) replace(index, { destinationKey: undefined }, true);
      flashStatus(result.message ?? (result.ok ? 'Buffer account removed.' : 'Buffer account was not removed.'), result.ok ? 'success' : 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveMedium = (token: string) => {
    setBusy(true);
    void window.mmg.settings.set({ mediumIntegrationToken: token }).then((saved) => {
      onMediumConfigured(saved.mediumTokenConfigured);
      setMediumToken('');
      flashStatus(token ? 'Medium token saved.' : 'Medium token removed.', 'success');
    }).catch((error: unknown) => {
      flashStatus(error instanceof Error ? error.message : String(error), 'error');
    }).finally(() => setBusy(false));
  };

  const connectDirect = async (channel: IntegrationChannel, index: number) => {
    const secret = secrets[channel.id] ?? { identifier: '', secret: '', authorUrn: '' };
    const destinationKey = channel.destinationKey && isDestinationKey(channel.destinationKey)
      ? channel.destinationKey
      : slug(channel.label) || slug(channel.platform);
    if (!destinationKey || !isDestinationKey(destinationKey)) {
      flashStatus('Give this channel a name that can become a destination key.', 'error');
      return;
    }
    setBusy(true);
    try {
      const route = await window.mmg.marketing.savePublishingRoute({
        destinationKey,
        channel: channel.platform,
        providerId: channel.providerId,
        label: channel.label,
      });
      if (!route.ok) {
        flashStatus(route.message, 'error');
        return;
      }
      const connected = await window.mmg.marketing.connectPublishingAccount({
        providerId: channel.providerId,
        channel: channel.platform,
        destinationKey,
        label: channel.label,
        secret: {
          ...(channel.providerId === 'bluesky' ? { identifier: secret.identifier.trim(), appPassword: secret.secret } : {}),
          ...(channel.providerId === 'mastodon' ? { instanceUrl: secret.identifier.trim(), accessToken: secret.secret } : {}),
          ...(channel.providerId === 'linkedin' ? { accessToken: secret.secret, authorUrn: secret.authorUrn.trim() } : {}),
          ...(channel.providerId === 'threads' || channel.providerId === 'instagram'
            ? { identifier: secret.identifier.trim(), accessToken: secret.secret }
            : {}),
        },
      });
      if (!connected.ok) {
        flashStatus(connected.message, 'error');
        return;
      }
      replace(index, { destinationKey, providerId: channel.providerId }, true);
      setAccounts((current) => [...current.filter((account) => account.destinationKey !== destinationKey), connected.account]);
      const validation = connected.validation;
      flashStatus(
        validation
          ? validation.message
          : 'Credential saved in secure storage. Connection has not been checked yet.',
        validation && !validation.ok ? 'error' : 'success',
      );
    } finally {
      setBusy(false);
    }
  };

  const removeChannel = async (channel: IntegrationChannel, index: number) => {
    if (channel.destinationKey && channel.providerId === 'buffer') {
      const result = await window.mmg.marketing.unmapBufferDestination(channel.destinationKey);
      if (result.status && Array.isArray(result.status.channels)) applyBuffer(result.status);
    }
    if (channel.destinationKey && channel.providerId !== 'buffer' && channel.providerId !== 'none' && channel.providerId !== 'manual') {
      await window.mmg.marketing.removePublishingRoute(channel.destinationKey);
      await window.mmg.marketing.disconnectPublishingAccount(channel.destinationKey);
    }
    onChannels(channels.filter((_, itemIndex) => itemIndex !== index), true);
  };

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3>Channels</h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          One list for journal remixes and campaign destinations. The website article stays the parent publication and is not a channel.
        </p>
        <ul className="journal-remix-setup">
          {channels.map((channel, index) => {
            const mapping = channel.providerId === 'buffer'
              ? buffer?.mappings?.find((item) => item.destinationKey === channel.destinationKey)
              : undefined;
            const matches = channel.providerId === 'buffer'
              ? (buffer?.channels ?? []).filter((item) => mapBufferServiceToMarketingChannel(item.service) === channel.platform)
              : [];
            const account = accounts.find((item) => item.destinationKey === channel.destinationKey);
            const secret = secrets[channel.id] ?? { identifier: '', secret: '', authorUrn: '' };
            return (
              <li key={channel.id} className="journal-remix-setup-row">
                <input
                  className="journal-remix-setup-name"
                  value={channel.label}
                  disabled={backendMissing}
                  aria-label={`Channel ${index + 1}`}
                  onChange={(event) => replace(index, { label: event.target.value }, false)}
                  onBlur={(event) => replace(index, { label: event.target.value }, true)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                  }}
                />
                <select
                  className="journal-remix-setup-pick"
                  aria-label={`Platform for ${channel.label}`}
                  value={channel.platform}
                  disabled={backendMissing}
                  onChange={(event) => replace(index, { platform: event.target.value }, true)}
                >
                  {PLATFORMS.map((platform) => (
                    <option key={platform} value={platform}>{labelForMarketingChannel(platform)}</option>
                  ))}
                </select>
                <select
                  className="journal-remix-setup-pick"
                  aria-label={`Provider for ${channel.label}`}
                  value={channel.providerId}
                  disabled={backendMissing}
                  onChange={(event) => replace(index, { providerId: event.target.value }, true)}
                >
                  {providerChoices(channel.platform).map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.label}</option>
                  ))}
                </select>
                <div className="journal-remix-setup-config">
                  {channel.providerId === 'buffer' ? (
                    mapping ? (
                      <>
                        <span className="journal-remix-setup-using">Using {mapping.label}</span>
                        <button type="button" className="btn" disabled={busy || backendMissing} onClick={() => void unmapAccount(channel, index)}>Unmap</button>
                      </>
                    ) : buffer?.connected && matches.length > 0 ? (
                      <>
                        <select
                          aria-label={`Buffer account for ${channel.label}`}
                          value={choice[channel.id] ?? ''}
                          disabled={busy}
                          onChange={(event) => setChoice((current) => ({ ...current, [channel.id]: event.target.value }))}
                        >
                          <option value="">Choose a Buffer account</option>
                          {matches.map((item) => (
                            <option key={item.id} value={item.id}>{item.displayName}</option>
                          ))}
                        </select>
                        <button type="button" className="btn" disabled={busy || !choice[channel.id]} onClick={() => void mapAccount(channel, index)}>Use account</button>
                      </>
                    ) : (
                      <span className="page-sub journal-remix-setup-using">
                        {buffer?.connected
                          ? `No ${labelForMarketingChannel(channel.platform as never)} account in Buffer yet.`
                          : 'Connect Buffer above, then choose the account.'}
                      </span>
                    )
                  ) : null}
                  {channel.providerId === 'manual' && channel.platform === 'medium' ? (
                    <>
                      <input
                        type="password"
                        value={mediumToken}
                        autoComplete="off"
                        disabled={backendMissing || busy}
                        aria-label="Medium integration token"
                        placeholder={mediumTokenConfigured ? 'Token saved' : 'Medium integration token'}
                        onChange={(event) => setMediumToken(event.target.value)}
                      />
                      <button type="button" className="btn primary" disabled={backendMissing || busy || !mediumToken.trim()} onClick={() => saveMedium(mediumToken.trim())}>Save token</button>
                      <button type="button" className="btn" disabled={backendMissing || busy || !mediumTokenConfigured} onClick={() => saveMedium('')}>Clear</button>
                    </>
                  ) : null}
                  {channel.providerId === 'manual' && channel.platform !== 'medium' ? (
                    <span className="page-sub journal-remix-setup-using">Confirm with the published URL on the promotion.</span>
                  ) : null}
                  {channel.providerId === 'none' ? (
                    <span className="page-sub journal-remix-setup-using">No publisher yet.</span>
                  ) : null}
                  {['bluesky', 'mastodon', 'linkedin', 'threads', 'instagram'].includes(channel.providerId) ? (
                    account ? (
                      <>
                        <span className="page-sub journal-remix-setup-using">
                          Credential saved. A connection check does not publish.
                        </span>
                        <button
                          type="button"
                          className="btn"
                          disabled={busy || backendMissing}
                          onClick={() => {
                            setBusy(true);
                            void window.mmg.marketing.validatePublishingAccount({
                              providerId: channel.providerId,
                              destinationKey: channel.destinationKey ?? '',
                            }).then((result) => {
                              flashStatus(result.message, result.ok ? 'success' : 'error');
                            }).finally(() => setBusy(false));
                          }}
                        >
                          Check connection
                        </button>
                      </>
                    ) : (
                      <>
                        {channel.providerId !== 'linkedin' ? (
                          <input
                            aria-label={
                              channel.providerId === 'bluesky'
                                ? 'Bluesky identifier'
                                : channel.providerId === 'mastodon'
                                  ? 'Mastodon instance URL'
                                  : 'Account id'
                            }
                            placeholder={
                              channel.providerId === 'bluesky'
                                ? 'handle.bsky.social'
                                : channel.providerId === 'mastodon'
                                  ? 'https://instance.example'
                                  : 'user id'
                            }
                            value={secret.identifier}
                            onChange={(event) => setSecrets((current) => ({ ...current, [channel.id]: { ...secret, identifier: event.target.value } }))}
                          />
                        ) : (
                          <input
                            aria-label="LinkedIn person URN"
                            placeholder="urn:li:person:…"
                            value={secret.authorUrn}
                            onChange={(event) => setSecrets((current) => ({ ...current, [channel.id]: { ...secret, authorUrn: event.target.value } }))}
                          />
                        )}
                        <input
                          type="password"
                          aria-label={channel.providerId === 'bluesky' ? 'Bluesky app password' : 'Access token'}
                          placeholder={channel.providerId === 'bluesky' ? 'App password' : 'Access token'}
                          value={secret.secret}
                          onChange={(event) => setSecrets((current) => ({ ...current, [channel.id]: { ...secret, secret: event.target.value } }))}
                        />
                        <button type="button" className="btn" disabled={busy || backendMissing} onClick={() => void connectDirect(channel, index)}>Connect</button>
                      </>
                    )
                  ) : null}
                </div>
                <button type="button" className="btn" disabled={backendMissing} onClick={() => void removeChannel(channel, index)}>Remove</button>
              </li>
            );
          })}
        </ul>
        <div className="toolbar">
          <button
            type="button"
            className="btn"
            disabled={backendMissing}
            onClick={() => onChannels([
              ...channels,
              { id: `channel-${crypto.randomUUID()}`, label: 'New channel', platform: 'other', providerId: 'none' },
            ], true)}
          >
            Add channel
          </button>
        </div>
      </div>
    </section>
  );
}
