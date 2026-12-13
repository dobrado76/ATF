import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateDemoLibrary } from './generate.js';
import { DEMO_PACKAGES } from './registry.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function generate(packageId: string): string {
  const pkg = DEMO_PACKAGES.find((item) => item.id === packageId);
  if (!pkg) throw new Error(packageId);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `mcc-demo-${packageId}-`));
  roots.push(root);
  generateDemoLibrary(pkg, root);
  return root;
}

describe('demo desk briefings', () => {
  // Foundation packs 02–06 install into every demo; generation needs headroom under CI load.
  it.each(['emberforge', 'meridian', 'watershed'] as const)(
    '%s stores a formatted Chief of Staff reply',
    (packageId) => {
      const root = generate(packageId);
      const conversations = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'cto-conversations.json'), 'utf8')) as {
        conversations: Array<{ id: string; employeeId: string; title: string; origin: string }>;
      };
      expect(conversations.conversations).toHaveLength(1);
      const desk = conversations.conversations[0]!;
      expect(desk.title).toBe('Desk briefing');
      expect(desk.origin).toBe('desktop');

      const eventsDir = path.join(root, 'workforce', 'events');
      const replies = fs.readdirSync(eventsDir).flatMap((file) => {
        const event = JSON.parse(fs.readFileSync(path.join(eventsDir, file), 'utf8')) as {
          category?: string;
          title?: string;
          correlationId?: string;
          actorEmployeeId?: string;
        };
        return event.category === 'reply' && event.correlationId === desk.id ? [event] : [];
      });
      expect(replies).toHaveLength(1);
      const reply = replies[0]!;
      expect(reply.actorEmployeeId).toBe(desk.employeeId);
      expect(reply.title).toMatch(/^# /);
      expect(reply.title).toContain('**');
      expect(reply.title).toContain('\n- ');
      expect(reply.title).toContain('| --- | --- | --- |');

      const statuses = fs.readdirSync(eventsDir).flatMap((file) => {
        const event = JSON.parse(fs.readFileSync(path.join(eventsDir, file), 'utf8')) as {
          category?: string;
          title?: string;
          correlationId?: string;
        };
        return event.category === 'status' && event.correlationId === desk.id ? [event] : [];
      });
      expect(statuses.length).toBeGreaterThanOrEqual(3);
      expect(statuses.some((item) => /Gathering/i.test(item.title ?? ''))).toBe(true);

      const systemKinds = fs.readdirSync(eventsDir).flatMap((file) => {
        const event = JSON.parse(fs.readFileSync(path.join(eventsDir, file), 'utf8')) as {
          category?: string;
          correlationId?: string;
        };
        return event.correlationId === desk.id
          && (event.category === 'objective_created'
            || event.category === 'decision'
            || event.category === 'blocker')
          ? [event.category!]
          : [];
      });
      expect(new Set(systemKinds)).toEqual(new Set(['objective_created', 'decision', 'blocker']));

      const scenarios = JSON.parse(fs.readFileSync(path.join(root, 'demo', 'scenarios.json'), 'utf8')) as {
        scenarios: Array<{ id: string }>;
      };
      const scenarioId = packageId === 'emberforge' ? 'ember-desk-briefing' : `${packageId}-desk-briefing`;
      expect(scenarios.scenarios.some((item) => item.id === scenarioId)).toBe(true);
    },
    30_000,
  );

  it('keeps each briefing inside its own organisation', () => {
    const ember = replyText(generate('emberforge'));
    const meridian = replyText(generate('meridian'));
    const watershed = replyText(generate('watershed'));
    expect(ember).toContain('Emberforge');
    expect(ember).not.toContain('Meridian');
    expect(ember).not.toContain('Watershed');
    expect(meridian).toContain('Meridian');
    expect(meridian).not.toContain('Emberforge');
    expect(watershed).toContain('Watershed');
    expect(watershed).not.toContain('Emberforge');
  }, 60_000);

  it('writes the same briefing twice', () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const first = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-demo-a-'));
    const second = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-demo-b-'));
    roots.push(first, second);
    generateDemoLibrary(pkg, first);
    generateDemoLibrary(pkg, second);
    const file = path.join('workforce', 'cto-conversations.json');
    expect(fs.readFileSync(path.join(first, file), 'utf8')).toBe(fs.readFileSync(path.join(second, file), 'utf8'));
  }, 60_000);
});

function replyText(root: string): string {
  const conversations = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'cto-conversations.json'), 'utf8')) as {
    conversations: Array<{ id: string }>;
  };
  const id = conversations.conversations[0]!.id;
  const eventsDir = path.join(root, 'workforce', 'events');
  for (const file of fs.readdirSync(eventsDir)) {
    const event = JSON.parse(fs.readFileSync(path.join(eventsDir, file), 'utf8')) as { category?: string; title?: string; correlationId?: string };
    if (event.category === 'reply' && event.correlationId === id) return event.title ?? '';
  }
  return '';
}
