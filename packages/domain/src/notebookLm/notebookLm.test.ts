import { describe, expect, it } from 'vitest';
import {
  NOTEBOOKLM_CAPABILITY_MATRIX,
  capabilityFor,
  executionModeForOutput,
} from './capabilityMatrix.js';
import { attachImportedAsset, createProductionPackage, markPackageAwaitingUser, pendingUserActions } from './jobs.js';
import { compileNotebookLmPrompt, researchToMediaPreview } from './promptCompiler.js';
import { getNotebookLmPreset } from './presets.js';
import { buildSourcePackage, detectRoleConflicts } from './sourcePackage.js';

describe('NotebookLM capability matrix', () => {
  it('marks consumer generation as assisted and does not claim video/infographic enterprise API', () => {
    expect(capabilityFor('audio_overview.generate', false).mode).toBe('manual_assisted');
    expect(capabilityFor('video_overview.generate', true).mode).toBe('unsupported');
    expect(capabilityFor('infographic.generate', true).level).toBe('unsupported');
    expect(capabilityFor('audio_overview.generate', true).mode).toBe('api');
    expect(NOTEBOOKLM_CAPABILITY_MATRIX.documentationNotes.length).toBeGreaterThan(2);
  });

  it('selects execution mode per output type', () => {
    expect(executionModeForOutput('audio_overview', false)).toBe('manual_assisted');
    expect(executionModeForOutput('audio_overview', true)).toBe('api');
    expect(executionModeForOutput('video_overview', true)).toBe('manual_assisted');
    expect(capabilityFor('video_overview.generate', true).level).toBe('unsupported');
  });
});

describe('prompt compiler', () => {
  it('compiles Research-to-Media Package with complementary media roles', () => {
    const compiled = compileNotebookLmPrompt({
      presetId: 'research-to-media-package',
      fields: {
        audience: 'educated_non_specialists',
        depth: 'detailed',
        terminologyPolicy: 'Retain the report\'s precise terminology',
      },
      outputTypes: ['audio_overview', 'video_overview', 'infographic'],
    });
    expect(compiled.outputTypes).toHaveLength(3);
    expect(compiled.prompt.toLowerCase()).toContain('complementary');
    expect(compiled.prompt.toLowerCase()).toMatch(/podcast|conversational/);
    expect(compiled.prompt.toLowerCase()).toMatch(/video|conceptual/);
    expect(compiled.prompt.toLowerCase()).toMatch(/infographic|relationship/);
    expect(researchToMediaPreview({
      outputCount: 3,
      audience: 'educated_non_specialists',
      depth: 'detailed',
    })).toContain('educated non-specialists');
  });

  it('loads scientific deep dive preset', () => {
    const preset = getNotebookLmPreset('scientific-deep-dive-podcast');
    expect(preset?.providerOptions?.audioFormat).toBe('Deep Dive');
  });
});

describe('source package and jobs', () => {
  it('dedupes sources and flags missing authoritative role', () => {
    const pkg = buildSourcePackage({
      title: 'Functional Agency sources',
      sources: [
        {
          title: 'Functional Agency paper',
          role: 'supporting',
          originKind: 'document',
          documentId: 'doc-1',
          contentHash: 'abc',
        },
        {
          title: 'Functional Agency paper',
          role: 'supporting',
          originKind: 'document',
          documentId: 'doc-1',
          contentHash: 'abc',
        },
      ],
    });
    expect(pkg.sources).toHaveLength(1);
    expect(pkg.duplicatesRemoved).toBe(1);
    expect(detectRoleConflicts(pkg).some((w) => /authoritative/i.test(w))).toBe(true);
  });

  it('creates multi-output package, awaits user, imports without fabricating API success', () => {
    const sources = buildSourcePackage({
      title: 'Report sources',
      sources: [{
        title: 'Monthly quality report',
        role: 'authoritative',
        originKind: 'document',
        documentId: 'doc-quality',
        contentHash: 'h1',
      }],
    });
    const { package: pkg, warnings } = createProductionPackage({
      title: 'Research-to-Media Package',
      libraryId: 'lib-meridian',
      sourcePackage: sources,
      promptFields: { audience: 'educated_non_specialists', depth: 'detailed' },
      outputTypes: ['audio_overview', 'video_overview', 'infographic'],
      presetId: 'research-to-media-package',
      enterpriseApiConfigured: false,
    });
    expect(warnings.join(' ')).not.toMatch(/Unknown preset/);
    expect(pkg.childJobs).toHaveLength(3);
    expect(pkg.childJobs.every((j) => j.executionMode === 'manual_assisted' || j.executionMode === 'unsupported')).toBe(true);

    const awaiting = markPackageAwaitingUser(pkg);
    expect(awaiting.status).toBe('awaiting_user_action');
    expect(pendingUserActions(awaiting).length).toBeGreaterThanOrEqual(3);

    let next = attachImportedAsset(awaiting, { outputType: 'audio_overview', assetId: 'MMA_audio' });
    next = attachImportedAsset(next, { outputType: 'video_overview', assetId: 'MMA_video' });
    next = attachImportedAsset(next, { outputType: 'infographic', assetId: 'MMA_img' });
    expect(next.status).toBe('completed');
    expect(next.childJobs.every((j) => j.resultAssetIds.length === 1)).toBe(true);
  });
});
