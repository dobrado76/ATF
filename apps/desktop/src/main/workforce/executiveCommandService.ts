import path from 'node:path';
import {
  getExecutiveBriefing,
  getExecutiveCommandHome,
  listExecutiveBriefings,
  prepareExecutiveBriefing,
  prepareExecutiveItemAck,
  prepareExecutivePrefs,
  searchExecutiveFocus,
  type ExecutiveCommandPrefs,
} from '@mmg/domain/executiveCommand';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

export const executiveCommandService = {
  capabilities(): Result<{
    commandReady: true;
    ttsBriefingReady: false;
    videoBriefingReady: false;
    telegramDeliveryReady: false;
    multiLibraryPortfolioReady: false;
    honesty: string;
  }> {
    return {
      ok: true,
      commandReady: true,
      ttsBriefingReady: false,
      videoBriefingReady: false,
      telegramDeliveryReady: false,
      multiLibraryPortfolioReady: false,
      honesty:
        'Executive Command M1: Attention Engine rankings + HITL + Deliverables projection. Not a second prioritisation engine or approval registry. TTS/video/Telegram/multi-library portfolio are not ready.',
    };
  },

  home(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = getExecutiveCommandHome(opened.root, opened.libraryId);
    return { ...got, ok: true as const };
  },

  prepareBriefing(input: { depth?: ExecutiveCommandPrefs['depth']; format?: ExecutiveCommandPrefs['format'] } = {}): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareExecutiveBriefing(opened.root, { ...input, libraryId: opened.libraryId });
    return { ...got, ok: true as const };
  },

  listBriefings(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...listExecutiveBriefings(opened.root), ok: true as const };
  },

  getBriefing(briefingId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = getExecutiveBriefing(opened.root, briefingId);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  ack(input: {
    fingerprint: string;
    state: 'acknowledged' | 'deferred' | 'resolved';
    note?: string;
    deferUntil?: string;
  }): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareExecutiveItemAck(opened.root, input);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  savePrefs(patch: Partial<ExecutiveCommandPrefs>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...prepareExecutivePrefs(opened.root, patch), ok: true as const };
  },

  searchFocus(query: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...searchExecutiveFocus(opened.root, query, opened.libraryId), ok: true as const };
  },
};
