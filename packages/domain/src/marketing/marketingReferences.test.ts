import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { loadLibrary } from '../loadLibrary.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-marketing-refs-'));
  tempDirs.push(root);
  initLibrary({ root, name: 'Marketing reference test' });
  return root;
}

function writeJson(filePath: string, record: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
}

describe('marketing canonical references', () => {
  it('reports missing Project, Promotion, and Metric references', () => {
    const root = tempLibrary();
    const missingProject = 'MMG-PROJECT-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const missingPromotion = 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const missingMetric = 'MMG-METRIC-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';

    writeJson(path.join(root, 'ip', 'fixture', 'campaigns', 'launch', 'campaign.json'), {
      $schema: 'mmg://schemas/campaign/1.0.0',
      schemaVersion: '1.0.0',
      id: 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      entityType: 'campaign',
      title: 'Launch',
      status: 'planned',
      projectId: missingProject,
    });
    writeJson(
      path.join(
        root,
        'metrics',
        'observations',
        'MMG-METRICOBS-01J2Z6M5Y7E6K4H0F8N9XQ3R2T.json',
      ),
      {
        $schema: 'mmg://schemas/metric_observation/1.0.0',
        schemaVersion: '1.0.0',
        id: 'MMG-METRICOBS-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
        entityType: 'metric_observation',
        metricId: missingMetric,
        promotionId: missingPromotion,
        value: 42,
        observedAt: '2026-09-16T00:00:00.000Z',
      },
    );

    const snapshot = loadLibrary(root);
    const brokenMessages = snapshot.findings
      .filter((finding) => finding.code === 'broken_reference')
      .map((finding) => finding.message);

    expect(brokenMessages).toContain(`Missing referenced entity ${missingProject}`);
    expect(brokenMessages).toContain(`Missing referenced entity ${missingPromotion}`);
    expect(brokenMessages).toContain(`Missing referenced entity ${missingMetric}`);
  });
});
