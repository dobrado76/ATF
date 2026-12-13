import { buildIntegrationChannels } from '@mmg/domain/marketing/integrationChannels';
import {
  normalizeIntegrationChannels,
  normalizeJournalRemixTargets,
  type IntegrationChannel,
} from '../../../shared/contracts';

/** Saved catalog, or a one-time build from remix targets plus Buffer mappings and direct routes. */
export async function loadIntegrationChannels(): Promise<IntegrationChannel[]> {
  const settings = await window.mmg.settings.get();
  if (Array.isArray(settings.integrationChannels)) return normalizeIntegrationChannels(settings.integrationChannels);
  const remixTargets = normalizeJournalRemixTargets(settings.journalRemixTargets);
  let mappings: Array<{ destinationKey: string; channel: string; label: string }> = [];
  let routes: Array<{ destinationKey: string; channel: string; providerId: string; label: string }> = [];
  let canPersist = false;
  try {
    const buffer = await window.mmg.marketing.bufferStatus();
    if (buffer && Array.isArray(buffer.mappings) && Array.isArray(buffer.channels)) {
      mappings = buffer.mappings.map((mapping) => ({
        destinationKey: mapping.destinationKey,
        channel: mapping.channel,
        label: mapping.label,
      }));
      canPersist = true;
    }
  } catch {
    canPersist = false;
  }
  try {
    const listed = await window.mmg.marketing.listPublishingRoutes();
    if (!Array.isArray(listed)) canPersist = false;
    else routes = listed;
  } catch {
    canPersist = false;
  }
  const built = normalizeIntegrationChannels(buildIntegrationChannels({ remixTargets, mappings, routes }));
  if (!canPersist) return built;
  try {
    const saved = await window.mmg.settings.set({ integrationChannels: built });
    return Array.isArray(saved.integrationChannels) ? saved.integrationChannels : built;
  } catch {
    return built;
  }
}
