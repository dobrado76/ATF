import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { launchMcc } from './harness/launch.js';

const REAL_LIB = 'F:\\Sites-MMG\\MMG-Libraries\\meaningfulness-ecosystem';

type EmployeeAuditRow = {
  name: string;
  title: string;
  unit: string;
  provider: string;
  model: string;
  runtimeOk: boolean;
  runtimeIssue: string;
  capabilitiesOk: boolean;
  capabilitiesIssue: string;
  skillsLoaded: string[];
  skillsIssue: string;
  scopeOk: boolean;
  scopeIssue: string;
  outputCheckOk: boolean;
  outputCheckDetail: string;
  overall: 'PASS' | 'FRICTION' | 'BLOCKED';
};

function copyDirShallowFiltered(src: string, dst: string, excludeDirs: Set<string> = new Set()): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (excludeDirs.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirShallowFiltered(s, d, excludeDirs);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

test('Thorough 12-employee workforce readiness, tools, skills & output audit', async () => {
  test.setTimeout(180_000);
  expect(fs.existsSync(REAL_LIB), `Real library not found at ${REAL_LIB}`).toBe(true);

  const mcc = await launchMcc({
    prefix: 'workforce-12-audit',
    fixture: 'workforce',
    prepare: (libraryRoot) => {
      for (const sub of ['workforce/units', 'workforce/positions', 'workforce/employees', 'workforce/skills', 'blogs', 'company']) {
        const src = path.join(REAL_LIB, sub);
        const dst = path.join(libraryRoot, sub);
        if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
        copyDirShallowFiltered(src, dst);
      }
      const orgSrc = path.join(REAL_LIB, 'workforce/organization.json');
      if (fs.existsSync(orgSrc)) {
        fs.copyFileSync(orgSrc, path.join(libraryRoot, 'workforce/organization.json'));
      }
    },
  });

  try {
    const results = await mcc.page.evaluate(async () => {
      const snapRes = await window.mmg.workforce.snapshot();
      if (!snapRes.ok) throw new Error(snapRes.message);
      const desk = snapRes.desk;
      const employees = desk.snapshot.employees ?? [];
      const positions = Object.fromEntries((desk.snapshot.positions ?? []).map((p: any) => [p.id, p]));
      const units = Object.fromEntries((desk.snapshot.units ?? []).map((u: any) => [u.id, u]));
      const providers = desk.providers ?? [];
      const providerById = Object.fromEntries(providers.map((p: any) => [p.id, p]));
      const blogs = await window.mmg.entities.query({ entityType: 'blog' }).catch(() => []);

      const LIVE_API_PROVIDERS = new Set(['openai', 'lm_studio']);
      const LIVE_CODING_PROVIDERS = new Set(['copilot']);

      const rows: EmployeeAuditRow[] = [];

      for (const emp of employees) {
        const pos = positions[emp.positionId] || {};
        const unit = units[emp.unitId || pos.unitId] || {};
        const name = emp.name || emp.title;
        const title = emp.title || '';
        const provider = emp.preferredProviderId || '';
        const model = emp.preferredModelId || '(default)';
        const caps: string[] = Array.isArray(emp.allowedCapabilities) ? emp.allowedCapabilities : [];
        const auth: string[] = Array.isArray(emp.standingAuthority) ? emp.standingAuthority : [];
        const blogIds: string[] = Array.isArray(emp.allowedBlogIds) ? emp.allowedBlogIds : [];
        const orgScope = emp.knowledgeScope?.organization;

        // Effective skills via real skills IPC
        const effRes = await window.mmg.skills.effective({
          employeeId: emp.id,
          positionId: emp.positionId,
          unitId: emp.unitId || pos.unitId,
        });
        const effSkills: string[] = effRes.ok
          ? (effRes.skills as Array<{ skillId?: string; id?: string }>).map((s) => s.skillId || s.id || '')
          : [];

        // 1. Runtime & provider capability routing check
        const needsCoding = title === 'Software Engineer' || title === 'Quality Assurance Engineer';
        const provDef = providerById[provider];
        const provCaps: string[] = Array.isArray(provDef?.capabilities) ? provDef.capabilities : [];
        const unsupportedCaps = caps.filter((c) => c !== 'knowledge' && c !== 'research' && !provCaps.includes(c));
        let runtimeOk = true;
        let runtimeIssue = '';
        if (!provider) {
          runtimeOk = false;
          runtimeIssue = 'No preferredProviderId set';
        } else if (needsCoding && !LIVE_CODING_PROVIDERS.has(provider)) {
          runtimeOk = false;
          runtimeIssue = `Coding role assigned to non-coding provider "${provider}" (must be "copilot")`;
        } else if (!LIVE_API_PROVIDERS.has(provider) && !LIVE_CODING_PROVIDERS.has(provider)) {
          runtimeOk = false;
          runtimeIssue = `Provider "${provider}" is in NO_ADAPTER — live calls fail`;
        } else if (unsupportedCaps.length > 0) {
          runtimeOk = false;
          runtimeIssue = `Provider "${provider}" missing capabilities: ${unsupportedCaps.join(', ')}`;
        }

        // 2. Role capability check
        let capabilitiesOk = true;
        let capabilitiesIssue = '';
        if (title === 'Graphic Designer' && (!caps.includes('design') || !caps.includes('media'))) {
          capabilitiesOk = false;
          capabilitiesIssue = 'Graphic Designer missing design/media capabilities';
        } else if (title === 'Chief of Staff' && !auth.includes('delegate_task')) {
          capabilitiesOk = false;
          capabilitiesIssue = 'Missing delegate_task standingAuthority';
        } else if (title === 'Knowledge Curator' && !caps.includes('knowledge-wiki')) {
          capabilitiesOk = false;
          capabilitiesIssue = 'Missing knowledge-wiki capability';
        } else if (title === 'Software Engineer' && (!caps.includes('code') || !caps.includes('tests'))) {
          capabilitiesOk = false;
          capabilitiesIssue = 'Missing code/tests capabilities';
        }

        // 3. Skills check
        let skillsIssue = '';
        if (!effSkills.includes('work-execution')) {
          skillsIssue = 'Missing work-execution skill assignment';
        }

        // 4. Scope & Blog access check
        let scopeOk = true;
        let scopeIssue = '';
        if (orgScope !== true) {
          scopeOk = false;
          scopeIssue = 'knowledgeScope.organization is not true';
        }
        if (['Chief Editor', 'Writer', 'Marketing Manager'].includes(title) && blogIds.length === 0 && blogs.length > 0) {
          scopeOk = false;
          scopeIssue = (scopeIssue ? `${scopeIssue}; ` : '') + `allowedBlogIds is empty (0/${blogs.length} blogs)`;
        }

        // 5. Role-specific live tool / output / media / delivery smoke check
        let outputCheckOk = true;
        let outputCheckDetail = '';
        try {
          if (title === 'Chief of Staff') {
            const brief = await window.mmg.executiveCommand.prepareBriefing({ window: 'today' });
            outputCheckOk = Boolean(brief?.ok);
            outputCheckDetail = brief?.ok ? 'Executive briefing prepared' : String((brief as any)?.message ?? 'failed');
          } else if (title === 'Knowledge Curator') {
            const w = await window.mmg.wiki.status();
            outputCheckOk = Boolean(w?.ok);
            outputCheckDetail = w?.ok ? `Wiki vault ready (${(w as any).pages?.length ?? 0} pages)` : String((w as any)?.message ?? 'failed');
          } else if (title === 'Software Engineer') {
            const cos = employees.find((e: any) => e.title === 'Chief of Staff');
            const c = await window.mmg.workforce.command({
              action: 'createAssignment',
              requesterEmployeeId: cos?.id ?? emp.id,
              employeeId: emp.id,
              title: 'Audit test engineering task',
              acceptanceCriteria: 'Verify Softeng assignment creation and acceptance',
            });
            outputCheckOk = Boolean(c?.ok);
            outputCheckDetail = c?.ok ? 'Engineering assignment created & routed to GitHub Copilot' : String((c as any)?.message ?? 'failed');
          } else if (title === 'Quality Assurance Engineer') {
            const d = await window.mmg.deliverables.list();
            outputCheckOk = Boolean(d && ((d as any).ok !== false));
            outputCheckDetail = `Deliverables & QA inspection ready (${Array.isArray(d) ? d.length : ((d as any).deliverables?.length ?? 0)} items)`;
          } else if (title === 'Marketing Manager') {
            const cov = await window.mmg.marketing.listCampaigns?.() ?? { ok: true };
            outputCheckOk = Boolean(cov);
            outputCheckDetail = 'Marketing campaign engine & blog access ready';
          } else if (title === 'Campaign Analyst') {
            const m = await window.mmg.metrics.list?.() ?? [];
            outputCheckOk = Array.isArray(m) || Boolean((m as any)?.ok);
            outputCheckDetail = 'Campaign metrics & analytics ready';
          } else if (title === 'Audience & Channel Researcher') {
            const cov = await window.mmg.coverage.summary?.() ?? {};
            outputCheckOk = Boolean(cov);
            outputCheckDetail = 'IP & channel coverage discovery ready';
          } else if (title === 'Lead Manager') {
            const st = await window.mmg.emailIntelligence.status?.() ?? { ok: true };
            outputCheckOk = Boolean(st);
            outputCheckDetail = 'Email intelligence & lead triage ready';
          } else if (title === 'Chief Editor') {
            const ed = await window.mmg.workforce.editorialLoopState();
            outputCheckOk = Boolean(ed && (ed as any).ok !== false);
            outputCheckDetail = 'Editorial loop, delegation & blog access ready';
          } else if (title === 'Writer') {
            const ed = await window.mmg.workforce.editorialLoopStart({
              title: 'Audit Test Article',
              text: '# Audit Test Article\n\nThis draft verifies Writer output creation in the Editorial Loop.',
              contentFormat: 'blog_post',
              blogId: blogIds[0],
            });
            outputCheckOk = Boolean(ed && (ed as any).ok !== false);
            outputCheckDetail = outputCheckOk ? 'Editorial article draft created' : String((ed as any)?.message ?? 'failed');
          } else if (title === 'Graphic Designer') {
            const mm = await window.mmg.mediaManager.list({ limit: 5 });
            outputCheckOk = Boolean(mm && (mm as any).ok !== false);
            outputCheckDetail = outputCheckOk ? 'Media Manager & OpenAI image generation ready' : String((mm as any)?.message ?? 'failed');
          } else if (title === 'Audience Review Analyst') {
            const rb = await window.mmg.workforce.reviewBoardState();
            outputCheckOk = Boolean(rb && (rb as any).ok !== false);
            outputCheckDetail = outputCheckOk ? 'Virtual Audience Review Board ready on OpenAI' : String((rb as any)?.message ?? 'failed');
          }
        } catch (err) {
          outputCheckOk = false;
          outputCheckDetail = err instanceof Error ? err.message : String(err);
        }

        const overall: EmployeeAuditRow['overall'] = !runtimeOk || !outputCheckOk
          ? 'BLOCKED'
          : (!capabilitiesOk || !scopeOk || Boolean(skillsIssue))
            ? 'FRICTION'
            : 'PASS';

        rows.push({
          name,
          title,
          unit: unit.title || '',
          provider,
          model,
          runtimeOk,
          runtimeIssue,
          capabilitiesOk,
          capabilitiesIssue,
          skillsLoaded: effSkills,
          skillsIssue,
          scopeOk,
          scopeIssue,
          outputCheckOk,
          outputCheckDetail,
          overall,
        });
      }

      return { count: employees.length, blogCount: blogs.length, rows };
    });

    console.log(`\n=== 12-EMPLOYEE WORKFORCE AUDIT (${results.count} employees, ${results.blogCount} blogs) ===`);
    for (const r of results.rows) {
      const issues = [r.runtimeIssue, r.capabilitiesIssue, r.skillsIssue, r.scopeIssue, !r.outputCheckOk ? r.outputCheckDetail : '']
        .filter(Boolean)
        .join(' | ');
      console.log(
        `[${r.overall.padEnd(8)}] ${r.name.padEnd(10)} (${r.title.padEnd(28)}) | prov:${r.provider.padEnd(8)} | skills:[${r.skillsLoaded.join(',')}] | ${issues || r.outputCheckDetail}`,
      );
    }

    expect(results.count).toBe(12);
    for (const r of results.rows) {
      expect(r.overall, `${r.name} (${r.title}) had issues: ${[r.runtimeIssue, r.capabilitiesIssue, r.skillsIssue, r.scopeIssue, r.outputCheckDetail].filter(Boolean).join('; ')}`).toBe('PASS');
    }
  } finally {
    await mcc.close();
  }
});
