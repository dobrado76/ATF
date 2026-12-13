import type {
  AiCompletionRequest,
  AiCompletionResult,
  AiProvider,
  AiProviderKind,
} from './types.js';

/**
 * Deterministic mock provider for offline tests and AI-disabled demos.
 * Never calls the network.
 */
export class MockAiProvider implements AiProvider {
  readonly kind: AiProviderKind = 'mock';

  async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
    const started = Date.now();
    const user = request.messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
    const task = detectTask(user);

    let text: string;
    if (request.responseFormat === 'json') {
      text = JSON.stringify(mockPayload(task, user), null, 2);
    } else {
      text = `Mock summary for task ${task}: ${user.slice(0, 120)}`;
    }

    return {
      ok: true,
      text,
      provider: 'mock',
      model: 'mock-1.0',
      latencyMs: Date.now() - started,
    };
  }
}

function detectTask(user: string): string {
  if (user.includes('rewrite_journal_remix')) return 'rewrite_journal_remix';
  if (user.includes('analyze_marketing_effectiveness')) return 'analyze_marketing_effectiveness';
  if (user.includes('generate_marketing_variants')) return 'generate_marketing_variants';
  if (user.includes('add_new_asset')) return 'add_new_asset';
  if (user.includes('score_publication_appeal')) return 'score_publication_appeal';
  if (user.includes('suggest_tags')) return 'suggest_tags';
  if (user.includes('propose_relationships')) return 'propose_relationships';
  if (user.includes('explain_coverage_gaps')) return 'explain_coverage_gaps';
  return 'summarise_asset';
}

function mockPayload(task: string, user: string): Record<string, unknown> {
  const titleMatch = /title:\s*(.+)/i.exec(user);
  const title = titleMatch?.[1]?.trim() ?? 'Asset';
  const ipMatch = /preferredIpId:\s*(\S+)/i.exec(user);
  const ipId = ipMatch?.[1]?.trim() ?? 'MMG-IP-MOCK';
  switch (task) {
    case 'analyze_marketing_effectiveness': {
      const metricId = /"metricId":\s*"([^"]+)"/i.exec(user)?.[1] ?? '';
      const promotionId = /"promotionId":\s*"([^"]+)"/i.exec(user)?.[1] ?? '';
      return {
        summary:
          'The deterministic snapshot supports cautious comparison while retaining explicit data limitations.',
        recommendations: [
          {
            title: 'Review the strongest grounded pattern',
            rationale:
              'Use the retained observations to inspect why the leading Promotion differs before repeating it.',
            action:
              'Compare copy, channel, angle, and timing, then create a separate reviewed content proposal.',
            confidence: metricId ? 'medium' : 'low',
            evidence: metricId
              ? [{ metricId, promotionIds: promotionId ? [promotionId] : [] }]
              : [],
          },
        ],
        limitations: [
          'Provider metrics are descriptive and do not establish causal website attribution.',
        ],
      };
    }
    case 'generate_marketing_variants': {
      const channels =
        /selectedChannels:\s*(.+)/i
          .exec(user)?.[1]
          ?.split(',')
          .map((value) => value.trim())
          .filter(Boolean) ?? ['linkedin'];
      const sourceRef =
        /knownSourceRefs:\s*([^\s,]+)/i.exec(user)?.[1]?.trim() ?? '';
      return {
        strategy: {
          objective: `Build awareness and qualified interest in ${title}.`,
          audience: 'Readers most likely to benefit from the selected work.',
          keyMessage: `${title} offers a grounded idea worth exploring.`,
          callToAction: 'Read the selected work and consider its central idea.',
          rationale: 'Mock strategy derived from the selected Campaign and Asset context.',
        },
        angles: [
          {
            id: 'angle-grounded',
            title: 'Grounded insight',
            rationale: 'Lead with a source-supported idea from the selected material.',
            claims: sourceRef
              ? [
                  {
                    text: 'The selected work contains a practical idea for readers.',
                    grounding: 'grounded',
                    sourceRefs: [sourceRef],
                  },
                ]
              : [],
          },
          {
            id: 'angle-reflective',
            title: 'Reflective invitation',
            rationale: 'Invite the audience to consider the theme without inventing facts.',
            claims: [
              {
                text: 'A reflective question can invite meaningful engagement.',
                grounding: 'creative',
                sourceRefs: [],
              },
            ],
          },
        ],
        variants: channels.map((channel, index) => ({
          id: `variant-${index + 1}`,
          angleId: index % 2 === 0 ? 'angle-grounded' : 'angle-reflective',
          channel,
          title: `${title}: ${channel}`,
          body: `What might change if we explored the central idea in ${title} more deliberately?`,
          callToAction: 'Read more and join the conversation.',
          claims: sourceRef
            ? [
                {
                  text: 'This variant is grounded in the selected source.',
                  grounding: 'grounded',
                  sourceRefs: [sourceRef],
                },
              ]
            : [],
        })),
      };
    }
    case 'add_new_asset':
      return {
        asset: {
          title: `Proposed ${title}`.slice(0, 80),
          slug: 'proposed-new-asset',
          assetType: 'other',
          status: 'idea',
          ipId,
          priority: 'medium',
          tags: ['ai-proposed'],
        },
        rationale: 'Mock proposal derived from inspected source filenames.',
        evidence: ['Mock inspection only — replace with real provider output.'],
        summaryMarkdown: 'Mock summary for the proposed new asset.',
      };
    case 'suggest_tags':
      return {
        tags: ['pilot', 'mmg', 'review'],
        rationale: 'Mock tags derived from title and context.',
      };
    case 'propose_relationships':
      return {
        relationships: [
          {
            relationshipType: 'related_media',
            toHint: 'related documentation',
            confidence: 'low',
            rationale: 'Mock relationship suggestion.',
          },
        ],
      };
    case 'explain_coverage_gaps':
      return {
        gaps: [
          {
            kind: 'promotion',
            expectation: 'linkedin',
            explanation: 'Mock: LinkedIn promotion appears missing for launch coverage.',
            suggestedAction: 'Plan a LinkedIn post after website publish.',
          },
        ],
      };
    case 'rewrite_journal_remix':
      return {
        title: `${title} — channel draft`,
        description: 'A reworked description for this channel.',
        markdown: `Here is another pass on ${title}.\n\nThe facts stay with the parent article, and the wording is shaped for the channel.`,
      };
    case 'score_publication_appeal':
      return {
        overallScore: 72,
        abstractAppeal: 68,
        clarity: 75,
        discoverability: 70,
        summary:
          'Mock assessment: the abstract communicates the core contribution but could lead with clearer reader benefit.',
        suggestions: [
          'Open with a concrete problem statement readers recognise.',
          'Add one sentence on who should download/read the paper.',
          'Tighten jargon in the second paragraph.',
        ],
      };
    default:
      return {
        summary: `${title} is a mock-generated operational summary for review.`,
        highlights: ['Canonical record present', 'Coverage review recommended'],
        risks: ['Mock provider — not production analysis'],
      };
  }
}
