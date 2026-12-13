import {
  MARKETING_CHANNELS,
  isMarketingChannel,
  labelForMarketingChannel,
  resolveMarketingChannel,
  type MarketingChannel,
} from '@mmg/schemas';

export function MarketingChannelSelector({
  value,
  onChange,
}: {
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const legacyValues = value.filter((channel) => !isMarketingChannel(channel));
  const selected = new Set(value.filter(isMarketingChannel));
  const legacySemanticChannels = new Set(
    legacyValues
      .map((channel) => resolveMarketingChannel(channel)?.channel)
      .filter((channel): channel is MarketingChannel => channel !== undefined),
  );

  const toggle = (channel: (typeof MARKETING_CHANNELS)[number]) => {
    if (legacySemanticChannels.has(channel)) return;
    const nextSelected = new Set(selected);
    if (nextSelected.has(channel)) nextSelected.delete(channel);
    else nextSelected.add(channel);
    onChange([
      ...MARKETING_CHANNELS.filter((candidate) => nextSelected.has(candidate)),
      ...legacyValues,
    ]);
  };

  return (
    <div className="marketing-channel-selector">
      <div className="marketing-channel-grid" role="group" aria-label="Campaign channels">
        {MARKETING_CHANNELS.map((channel) => {
          const representedByLegacy = legacySemanticChannels.has(channel);
          const active = selected.has(channel) || representedByLegacy;
          return (
            <button
              key={channel}
              type="button"
              className={`btn ${active ? 'active' : ''}`}
              aria-pressed={active}
              disabled={representedByLegacy}
              title={
                representedByLegacy
                  ? 'This channel is retained through a legacy value shown below.'
                  : undefined
              }
              onClick={() => toggle(channel)}
            >
              {labelForMarketingChannel(channel)}
            </button>
          );
        })}
      </div>

      {legacyValues.length > 0 ? (
        <div className="marketing-legacy-aliases" aria-label="Legacy channel interpretations">
          {legacyValues.map((legacy) => {
            const resolved = resolveMarketingChannel(legacy);
            return (
              <div key={legacy} className="marketing-legacy-alias">
                <span className="badge warning">Legacy</span>
                <code>{legacy}</code>
                <span>
                  {resolved
                    ? `Interpreted as ${labelForMarketingChannel(resolved.channel)}${
                        resolved.destinationKey
                          ? ` using suggested destination ${resolved.destinationKey}`
                          : ''
                      }. Stored value is unchanged.`
                    : 'Unknown value is preserved and cannot be normalized automatically.'}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
