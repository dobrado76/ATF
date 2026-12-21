import { describe, expect, it, vi } from 'vitest';

vi.mock('../libraryService.js', () => ({ libraryService: { getRoot: () => undefined } }));

import { computerUseService } from './computerUseService.js';

describe('Computer Use session lifecycle', () => {
  it('refuses actions before approval and after rejection', async () => {
    const request = await computerUseService.requestSession({ backend: 'native_desktop' });
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error(request.message);
    const id = request.session.id;

    expect(await computerUseService.performAction(id, { kind: 'wait', ms: 0 }))
      .toMatchObject({ ok: false, code: 'HITL_APPROVAL_REQUIRED' });
    await computerUseService.rejectSession(id);
    expect(await computerUseService.performAction(id, { kind: 'wait', ms: 0 }))
      .toMatchObject({ ok: false, code: 'SESSION_STOPPED' });
  });

  it('refuses actions after an approved session is closed', async () => {
    const request = await computerUseService.requestSession({ backend: 'native_desktop' });
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error(request.message);
    const id = request.session.id;
    await computerUseService.approveSession(id);
    await computerUseService.closeSession(id);

    expect(await computerUseService.performAction(id, { kind: 'wait', ms: 0 }))
      .toMatchObject({ ok: false, code: 'SESSION_STOPPED' });
  });

  it('refuses actions after emergency stop', async () => {
    const request = await computerUseService.requestSession({ backend: 'native_desktop' });
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error(request.message);
    const id = request.session.id;
    await computerUseService.approveSession(id);
    await computerUseService.emergencyStop(id);

    expect(await computerUseService.performAction(id, { kind: 'wait', ms: 0 }))
      .toMatchObject({ ok: false, code: 'SESSION_STOPPED' });
  });
});
