import type { ExecutiveRoute, LifecycleStage } from './types.js';

const FULL_PATH: LifecycleStage[] = [
  'organisational_state',
  'attention',
  'investigation',
  'proposal',
  'work_specification',
  'approval',
  'capability_resolution',
  'selection',
  'execution',
  'verification',
  'delivery',
  'outcome_recording',
  'organisational_learning',
];

const LIGHT_PATH: LifecycleStage[] = [
  'work_specification',
  'execution',
  'verification',
  'delivery',
  'outcome_recording',
];

/**
 * Map an executive natural-language request onto the existing Work Engine entry point.
 * Does not invent a parallel execution path.
 */
export function routeExecutiveRequest(raw: string): ExecutiveRoute {
  const request = raw.trim();
  const lower = request.toLowerCase();

  if (/most valuable|what should we (work on|do) next|priorit(y|ise|ize) next/.test(lower)) {
    return {
      request,
      intent: 'next_valuable_work',
      workEngineRequest: [
        'Find the most valuable thing we should work on next.',
        'Use organisational context, open Attention items, stalled objectives and Capability Graph readiness.',
        'Produce an evidence-backed shortlist with assumptions, then a plan-only recommendation for principal approval.',
      ].join(' '),
      suggestedPolicy: 'plan_only',
      stages: ['organisational_state', 'attention', 'investigation', 'proposal', 'approval'],
      assumptionsToReview: [
        '“Most valuable” is judged against stated objectives in the library — not invented priorities.',
      ],
      notes: [
        'Uses Attention + planning + Advisor challenge patterns; does not dispatch work until approved.',
      ],
    };
  }

  if (/publishing priorit|change our priorit|evaluate whether we should/.test(lower)) {
    return {
      request,
      intent: 'evaluate_priorities',
      workEngineRequest: [
        request,
        'Compare alternatives with evidence from campaigns, strategic scenarios if present, and Assumption Registry unknowns.',
        'Do not silently change live publication schedules.',
      ].join(' '),
      suggestedPolicy: 'plan_only',
      stages: ['organisational_state', 'investigation', 'proposal', 'approval'],
      assumptionsToReview: [
        'Any ranking of priorities depends on stated objectives and current commitments.',
      ],
      notes: ['Strategic Scenarios may inform comparison; JEV is judgment-only, not a simulator.'],
    };
  }

  if (/create a plan and implement|plan and implement|implement it/.test(lower)) {
    return {
      request,
      intent: 'plan_and_implement',
      workEngineRequest: request,
      suggestedPolicy: 'supervised',
      stages: FULL_PATH,
      assumptionsToReview: [
        'Consequential steps still require approval under Supervised execution.',
        'Restricted actions (deploy, privilege, external send) always need human approval.',
      ],
      notes: [
        'Same Work Engine path as any human-requested outcome — no separate AI execution lane.',
      ],
    };
  }

  if (/task delegation|improve.*delegat/.test(lower)) {
    return {
      request,
      intent: 'improve_delegation',
      workEngineRequest: [
        request,
        'Investigate delegation failures using Attention, Capability Graph and Organisational Learning observations.',
        'Propose bounded changes; Product Evolution if MCC software must change; otherwise planning/self-improvement.',
      ].join(' '),
      suggestedPolicy: 'supervised',
      stages: FULL_PATH,
      assumptionsToReview: [
        'Past failures may be model, skill, permission or specification issues — diagnose before changing routing.',
      ],
      notes: ['Preserve model-independent employee identity when recommending model changes.'],
    };
  }

  if (/employee keeps failing|why .*fail|investigate why/.test(lower)) {
    return {
      request,
      intent: 'investigate_employee',
      workEngineRequest: [
        request,
        'Pull Health Check history, Work Specification outcomes, Capability Graph readiness and MIR routing notes for the named employee.',
        'Report evidence; do not deactivate or reassign without approval.',
      ].join(' '),
      suggestedPolicy: 'plan_only',
      stages: ['organisational_state', 'investigation', 'proposal', 'approval'],
      assumptionsToReview: [
        'Failure may be environmental (missing capability, bad model) rather than the employee record.',
      ],
      notes: [],
    };
  }

  if (/better model|cheaper model|model for this/.test(lower)) {
    return {
      request,
      intent: 'better_model',
      workEngineRequest: [
        request,
        'Use Model Intelligence Registry and Adaptive Router evidence. Prefer economical verified-sufficient models; escalate only when justified.',
        'Do not recreate the employee or wipe skills/context when recommending a model change.',
      ].join(' '),
      suggestedPolicy: 'plan_only',
      stages: ['investigation', 'proposal', 'approval', 'selection'],
      assumptionsToReview: [
        'Cost/quality trade-offs need MIR evaluation history — do not invent benchmarks.',
      ],
      notes: ['Employee identity remains independent of the recommended model.'],
    };
  }

  if (/missing feature|features? mcc|product evolution|useful features/.test(lower)) {
    return {
      request,
      intent: 'missing_features',
      workEngineRequest: [
        request,
        'Discover Product Evolution candidates with anti-bloat gates and evidence vs speculative labelling.',
        'Do not modify the running executable; approved software changes use the development supervisor.',
      ].join(' '),
      suggestedPolicy: 'plan_only',
      stages: ['organisational_state', 'investigation', 'proposal', 'approval'],
      assumptionsToReview: [
        'A missing feature claim needs evidence of unmet need inside MCC’s mission.',
      ],
      notes: ['Promote into Product Evolution — never silent self-patching.'],
    };
  }

  const trivial = request.length < 80 && !/implement|deploy|hire|budget|permission/i.test(lower);
  return {
    request,
    intent: 'generic_outcome',
    workEngineRequest: request,
    suggestedPolicy: trivial ? 'supervised' : 'supervised',
    stages: trivial ? LIGHT_PATH : FULL_PATH,
    assumptionsToReview: [
      'Use authorised library context; do not invent missing organisational facts.',
      'If consequential assumptions remain unresolved, surface them before irreversible steps.',
    ],
    notes: [
      'Lightweight paths skip Attention/Proposal when the request is a clear authorised outcome.',
      'Governance and evidence principles remain the same.',
    ],
  };
}
