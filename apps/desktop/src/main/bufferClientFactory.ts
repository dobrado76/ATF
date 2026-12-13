import {
  BufferClient,
  type BufferClientLike,
  type BufferPublishingClientLike,
} from './bufferClient.js';
import { BufferE2eMockClient } from './bufferE2eMockClient.js';
import { bufferRequestGate } from './bufferRequestGate.js';

export type CompleteBufferClient = BufferClientLike & BufferPublishingClientLike;

let e2eClient: CompleteBufferClient | null = null;

export function createBufferClient(): CompleteBufferClient {
  const useE2eMock =
    process.env.MMG_E2E_BUFFER_MOCK === '1' &&
    typeof process.env.MMG_E2E_LIBRARY_ROOT === 'string';
  if (!useE2eMock) return new BufferClient({ gate: bufferRequestGate });
  e2eClient ??= new BufferE2eMockClient();
  return e2eClient;
}
