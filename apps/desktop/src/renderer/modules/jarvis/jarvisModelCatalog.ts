import {
  JARVIS_REALTIME_MODEL_OPTIONS,
  formatJarvisChatModelOptionLabel,
  formatJarvisRealtimeOptionLabel,
  type JarvisRealtimeModel,
  type JarvisRealtimeModelOption,
  type JarvisRealtimeVoice,
} from '@mmg/domain/jarvis';

export type JarvisConnectionCatalogEntry = {
  id: string;
  name: string;
  provider: string;
  providerLabel: string;
  isLocal: boolean;
  hasKey: boolean;
  defaultModel: string;
  models: string[];
};

export type JarvisRealtimeCatalogEntry = JarvisRealtimeModelOption & {
  available: boolean;
};

export type JarvisModelsCatalogResponse = {
  ok?: boolean;
  activeConnectionId?: string | null;
  activeModel?: string;
  activeRealtimeModel?: JarvisRealtimeModel;
  activeVoice?: JarvisRealtimeVoice;
  connections?: JarvisConnectionCatalogEntry[];
  realtimeModels?: JarvisRealtimeCatalogEntry[];
};

const SEP = '::';

export function encodeJarvisChatModelValue(connectionId: string | null, model: string): string {
  return `${connectionId ?? ''}${SEP}${model}`;
}

export function decodeJarvisChatModelValue(raw: string): { connectionId: string | null; model: string } {
  const idx = raw.indexOf(SEP);
  if (idx < 0) return { connectionId: null, model: raw.trim() };
  const connId = raw.slice(0, idx).trim();
  const model = raw.slice(idx + SEP.length).trim();
  return { connectionId: connId || null, model };
}

export function defaultRealtimeCatalog(): JarvisRealtimeCatalogEntry[] {
  return JARVIS_REALTIME_MODEL_OPTIONS.map((opt) => ({ ...opt, available: true }));
}

export { formatJarvisChatModelOptionLabel, formatJarvisRealtimeOptionLabel };
